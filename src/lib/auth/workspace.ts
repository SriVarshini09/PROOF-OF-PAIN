import crypto from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { conversations, getDb, products, workspaces, type Database, type Workspace } from "@/db";
import { getAuthenticatedUser, type AuthenticatedUser } from "./supabase";
import { getOrCreateVisitorToken, hashVisitorToken, readVisitorToken } from "./visitor";

const PLAN_RANK: Record<Workspace["planTier"], number> = {
  free: 0,
  starter: 1,
  pro: 2,
  agency: 3,
};

export interface ClaimWorkspaceResult {
  workspace: Workspace;
  migrated: boolean;
  mergedWorkspaceId: string | null;
  movedProductsCount: number;
  movedConversationsCount: number;
}

export async function claimWorkspace(
  db: Database,
  params: Parameters<typeof claimAnonymousWorkspace>[1]
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${params.userId}, 0))`);
    if (params.visitorTokenHash) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${params.visitorTokenHash}, 1))`
      );
    }
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, params.userId))
      .for("update");
    return claimAnonymousWorkspace(tx, params);
  });
}

/**
 * Migrates an anonymous visitor workspace (owner_user_id: null) to an authenticated user
 * without losing products, scans, competitors, or tracker conversations.
 */
export async function claimAnonymousWorkspace(
  db: Database,
  params: {
    userId: string;
    visitorTokenHash?: string | null;
  }
): Promise<ClaimWorkspaceResult> {
  const { userId, visitorTokenHash } = params;

  const [existingUserWorkspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, userId))
    .limit(1);

  const [anonWorkspace] = visitorTokenHash
    ? await db
        .select()
        .from(workspaces)
        .where(
          and(eq(workspaces.visitorTokenHash, visitorTokenHash), isNull(workspaces.ownerUserId))
        )
        .limit(1)
    : [];

  // Case A: User has no workspace yet, anonymous workspace exists -> claim in place
  if (!existingUserWorkspace && anonWorkspace) {
    const [claimed] = await db
      .update(workspaces)
      .set({ ownerUserId: userId, visitorTokenHash: hashVisitorToken(crypto.randomUUID()) })
      .where(and(eq(workspaces.id, anonWorkspace.id), isNull(workspaces.ownerUserId)))
      .returning();

    if (!claimed) throw new Error("Workspace claim conflict");
    return {
      workspace: claimed,
      migrated: true,
      mergedWorkspaceId: null,
      movedProductsCount: 0,
      movedConversationsCount: 0,
    };
  }

  // Case B: Both exist and are distinct -> merge anonymous workspace into user's workspace
  if (existingUserWorkspace && anonWorkspace && existingUserWorkspace.id !== anonWorkspace.id) {
    const movedProducts = await db
      .update(products)
      .set({ workspaceId: existingUserWorkspace.id })
      .where(eq(products.workspaceId, anonWorkspace.id))
      .returning({ id: products.id });

    // Migrate conversations while avoiding unique (workspace_id, evidence_item_id) collisions
    const [anonConversations, userConversations] = await Promise.all([
      db.select().from(conversations).where(eq(conversations.workspaceId, anonWorkspace.id)),
      db
        .select({ evidenceItemId: conversations.evidenceItemId })
        .from(conversations)
        .where(eq(conversations.workspaceId, existingUserWorkspace.id)),
    ]);

    const existingEvidenceIds = new Set(userConversations.map((c) => c.evidenceItemId));
    let movedConversationsCount = 0;

    for (const conv of anonConversations) {
      if (existingEvidenceIds.has(conv.evidenceItemId)) {
        await db.delete(conversations).where(eq(conversations.id, conv.id));
      } else {
        await db
          .update(conversations)
          .set({ workspaceId: existingUserWorkspace.id })
          .where(eq(conversations.id, conv.id));
        movedConversationsCount += 1;
      }
    }

    const bestPlan =
      PLAN_RANK[anonWorkspace.planTier] > PLAN_RANK[existingUserWorkspace.planTier]
        ? anonWorkspace.planTier
        : existingUserWorkspace.planTier;

    const mergedCredits =
      existingUserWorkspace.creditsRemaining +
      (anonWorkspace.planTier !== "free" ? anonWorkspace.creditsRemaining : 0);

    const [updatedUserWorkspace] = await db
      .update(workspaces)
      .set({
        planTier: bestPlan,
        creditsRemaining: mergedCredits,
      })
      .where(eq(workspaces.id, existingUserWorkspace.id))
      .returning();

    await db.delete(workspaces).where(eq(workspaces.id, anonWorkspace.id));

    return {
      workspace: updatedUserWorkspace ?? existingUserWorkspace,
      migrated: true,
      mergedWorkspaceId: anonWorkspace.id,
      movedProductsCount: movedProducts.length,
      movedConversationsCount,
    };
  }

  // Case C: User already has a workspace, nothing anonymous to claim
  if (existingUserWorkspace) {
    return {
      workspace: existingUserWorkspace,
      migrated: false,
      mergedWorkspaceId: null,
      movedProductsCount: 0,
      movedConversationsCount: 0,
    };
  }

  // Case D: Neither exists -> create a fresh workspace owned by userId
  const fallbackHash = hashVisitorToken(crypto.randomUUID());
  const [created] = await db
    .insert(workspaces)
    .values({
      ownerUserId: userId,
      visitorTokenHash: fallbackHash,
      planTier: "free",
      creditsRemaining: 1,
    })
    .returning();

  return {
    workspace: created!,
    migrated: false,
    mergedWorkspaceId: null,
    movedProductsCount: 0,
    movedConversationsCount: 0,
  };
}

export interface ResolvedWorkspaceContext {
  user: AuthenticatedUser | null;
  workspace: Workspace | null;
  visitorToken: string | null;
  visitorTokenHash: string | null;
  isNewVisitor: boolean;
}

/**
 * Resolves the active workspace for an incoming request without creating a new row.
 * Prefers the authenticated user's workspace, falling back to the visitor token cookie.
 */
export async function resolveActiveWorkspace(
  request: NextRequest,
  db: Database = getDb()
): Promise<ResolvedWorkspaceContext> {
  const user = await getAuthenticatedUser(request);
  const visitorToken = readVisitorToken(request);
  const visitorTokenHash = visitorToken ? hashVisitorToken(visitorToken) : null;

  if (user) {
    const [userWorkspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, user.id))
      .limit(1);

    if (userWorkspace) {
      return {
        user,
        workspace: userWorkspace,
        visitorToken,
        visitorTokenHash,
        isNewVisitor: false,
      };
    }

    // Auto-claim anonymous workspace if user is signed in
    const claimed = await claimWorkspace(db, {
      userId: user.id,
      visitorTokenHash,
    });
    return {
      user,
      workspace: claimed.workspace,
      visitorToken,
      visitorTokenHash,
      isNewVisitor: false,
    };
  }

  if (visitorTokenHash) {
    const [anonWorkspace] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.visitorTokenHash, visitorTokenHash), isNull(workspaces.ownerUserId)))
      .limit(1);

    return {
      user: null,
      workspace: anonWorkspace ?? null,
      visitorToken,
      visitorTokenHash,
      isNewVisitor: false,
    };
  }

  return {
    user: null,
    workspace: null,
    visitorToken: null,
    visitorTokenHash: null,
    isNewVisitor: false,
  };
}

/**
 * Ensures an active workspace exists for mutating endpoints like POST /api/scans.
 */
export async function ensureActiveWorkspace(
  request: NextRequest,
  db: Database = getDb()
): Promise<ResolvedWorkspaceContext & { workspace: Workspace }> {
  const resolved = await resolveActiveWorkspace(request, db);
  if (resolved.workspace) {
    return { ...resolved, workspace: resolved.workspace };
  }

  const { visitorToken, visitorTokenHash, isNew } = getOrCreateVisitorToken(request);
  const [inserted] = await db
    .insert(workspaces)
    .values({
      visitorTokenHash,
      planTier: "free",
      creditsRemaining: 1,
    })
    .returning();

  return {
    user: resolved.user,
    workspace: inserted!,
    visitorToken,
    visitorTokenHash,
    isNewVisitor: isNew,
  };
}
