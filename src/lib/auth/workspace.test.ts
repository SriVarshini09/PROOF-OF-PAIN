import { describe, expect, it, vi } from "vitest";
import type { Database, Workspace } from "@/db";
import { claimAnonymousWorkspace } from "./workspace";
import { hashVisitorToken } from "./visitor";

function createMockDbForClaim(scenario: {
  existingUserWorkspace?: Workspace | null;
  anonWorkspace?: Workspace | null;
  anonConversations?: Array<{ id: string; evidenceItemId: string }>;
  userConversations?: Array<{ evidenceItemId: string }>;
  movedProductIds?: string[];
}) {
  let selectIndex = 0;
  const selectResponses: unknown[][] = [
    scenario.existingUserWorkspace ? [scenario.existingUserWorkspace] : [],
    scenario.anonWorkspace ? [scenario.anonWorkspace] : [],
    scenario.anonConversations ?? [],
    scenario.userConversations ?? [],
  ];

  const updateCalls: Array<{ values: Record<string, unknown> }> = [];
  const deleteCalls: unknown[] = [];
  const insertCalls: Array<{ values: Record<string, unknown> }> = [];

  const mockDb = {
    select: vi.fn(() => {
      const idx = selectIndex++;
      const rows = selectResponses[idx] ?? [];
      return {
        from: vi.fn(() => ({
          where: vi.fn(() => {
            const chain = Promise.resolve(rows) as Promise<unknown[]> & {
              limit: ReturnType<typeof vi.fn>;
            };
            chain.limit = vi.fn(() => Promise.resolve(rows));
            return chain;
          }),
        })),
      };
    }),
    update: vi.fn(() => ({
      set: vi.fn((values: Record<string, unknown>) => {
        updateCalls.push({ values });
        return {
          where: vi.fn(() => {
            const returningRows =
              "ownerUserId" in values && scenario.anonWorkspace
                ? [{ ...scenario.anonWorkspace, ownerUserId: values.ownerUserId }]
                : "workspaceId" in values && scenario.movedProductIds
                  ? scenario.movedProductIds.map((id) => ({ id }))
                  : "planTier" in values && scenario.existingUserWorkspace
                    ? [
                        {
                          ...scenario.existingUserWorkspace,
                          planTier: values.planTier,
                          creditsRemaining: values.creditsRemaining,
                        },
                      ]
                    : [];
            const chain = Promise.resolve(returningRows) as Promise<unknown[]> & {
              returning: ReturnType<typeof vi.fn>;
            };
            chain.returning = vi.fn(() => Promise.resolve(returningRows));
            return chain;
          }),
        };
      }),
    })),
    delete: vi.fn(() => ({
      where: vi.fn((cond: unknown) => {
        deleteCalls.push(cond);
        return Promise.resolve([]);
      }),
    })),
    insert: vi.fn(() => ({
      values: vi.fn((values: Record<string, unknown>) => {
        insertCalls.push({ values });
        return {
          returning: vi.fn(() =>
            Promise.resolve([
              {
                id: "ws-created-1",
                ownerUserId: values.ownerUserId ?? null,
                visitorTokenHash: values.visitorTokenHash,
                planTier: values.planTier ?? "free",
                creditsRemaining: values.creditsRemaining ?? 1,
                createdAt: new Date(),
              },
            ])
          ),
        };
      }),
    })),
  };

  return { db: mockDb as unknown as Database, updateCalls, deleteCalls, insertCalls };
}

describe("claimAnonymousWorkspace", () => {
  it("claims an anonymous workspace in-place when user has no existing workspace", async () => {
    const visitorHash = hashVisitorToken("visitor-token-12345");
    const anonWs: Workspace = {
      id: "ws-anon-1",
      ownerUserId: null,
      visitorTokenHash: visitorHash,
      planTier: "free",
      creditsRemaining: 0,
      createdAt: new Date(),
    };

    const { db, updateCalls, deleteCalls } = createMockDbForClaim({
      existingUserWorkspace: null,
      anonWorkspace: anonWs,
    });

    const result = await claimAnonymousWorkspace(db, {
      userId: "user-uuid-1",
      visitorTokenHash: visitorHash,
    });

    expect(result.migrated).toBe(true);
    expect(result.workspace.id).toBe("ws-anon-1");
    expect(result.workspace.ownerUserId).toBe("user-uuid-1");
    expect(updateCalls).toHaveLength(1);
    expect(deleteCalls).toHaveLength(0);
  });

  it("merges anonymous products and non-duplicate conversations into an existing user workspace", async () => {
    const visitorHash = hashVisitorToken("visitor-token-merge");
    const existingWs: Workspace = {
      id: "ws-user-1",
      ownerUserId: "user-uuid-2",
      visitorTokenHash: "existing-hash",
      planTier: "starter",
      creditsRemaining: 4,
      createdAt: new Date(),
    };
    const anonWs: Workspace = {
      id: "ws-anon-2",
      ownerUserId: null,
      visitorTokenHash: visitorHash,
      planTier: "free",
      creditsRemaining: 1,
      createdAt: new Date(),
    };

    const { db, deleteCalls } = createMockDbForClaim({
      existingUserWorkspace: existingWs,
      anonWorkspace: anonWs,
      movedProductIds: ["prod-1", "prod-2"],
      anonConversations: [
        { id: "conv-anon-1", evidenceItemId: "ev-shared" },
        { id: "conv-anon-2", evidenceItemId: "ev-unique" },
      ],
      userConversations: [{ evidenceItemId: "ev-shared" }],
    });

    const result = await claimAnonymousWorkspace(db, {
      userId: "user-uuid-2",
      visitorTokenHash: visitorHash,
    });

    expect(result.migrated).toBe(true);
    expect(result.workspace.id).toBe("ws-user-1");
    expect(result.mergedWorkspaceId).toBe("ws-anon-2");
    expect(result.movedProductsCount).toBe(2);
    expect(result.movedConversationsCount).toBe(1);
    // 1 duplicate conversation deleted + 1 anonymous workspace deleted
    expect(deleteCalls).toHaveLength(2);
  });

  it("is idempotent when user already owns a workspace and no anonymous workspace exists", async () => {
    const existingWs: Workspace = {
      id: "ws-user-3",
      ownerUserId: "user-uuid-3",
      visitorTokenHash: "user-hash",
      planTier: "pro",
      creditsRemaining: 19,
      createdAt: new Date(),
    };

    const { db, updateCalls, insertCalls } = createMockDbForClaim({
      existingUserWorkspace: existingWs,
      anonWorkspace: null,
    });

    const result = await claimAnonymousWorkspace(db, {
      userId: "user-uuid-3",
      visitorTokenHash: hashVisitorToken("other-visitor-token"),
    });

    expect(result.migrated).toBe(false);
    expect(result.workspace.id).toBe("ws-user-3");
    expect(updateCalls).toHaveLength(0);
    expect(insertCalls).toHaveLength(0);
  });
});
