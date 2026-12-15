import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/radar/route";
import { PATCH } from "@/app/api/radar/[id]/route";
import { getDb } from "@/db";

const { resolve, send } = vi.hoisted(() => ({ resolve: vi.fn(), send: vi.fn() }));
vi.mock("@/db", async () => ({ ...(await import("@/db/schema")), getDb: vi.fn() }));
vi.mock("@/lib/auth", () => ({ resolveActiveWorkspace: resolve }));
vi.mock("@/lib/services/inngest-client", () => ({ inngest: { send } }));

const productId = "f5d87fbb-13db-4983-b143-b6eef5f09781";
const id = "b7139408-4d5f-4939-bb6f-40e34313a226";
const webhook = "https://hooks.slack.com/services/T1/B1/fixture";
const workspace = { id: "workspace", ownerUserId: "owner", planTier: "pro" };
const user = { id: "owner", email: "owner@example.invalid" };
const schedule = { id, productId, emailEnabled: true, slackWebhookUrl: webhook, cadence: "weekly" };
const context = { params: Promise.resolve({ id }) };

function request(body: object, method = "POST") {
  return new NextRequest("http://localhost/api/radar", { method, body: JSON.stringify(body) });
}

describe("Radar schedule API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resolve.mockResolvedValue({ workspace, user });
    send.mockResolvedValue({ ids: ["fixture"] });
    const row = { id: productId, name: "Proof", schedule, productWorkspaceId: workspace.id };
    const db = {
      select: () => ({
        from: () => ({
          innerJoin() {
            return this;
          },
          where: () => ({ limit: () => [row] }),
        }),
      }),
      insert: () => ({ values: (values: object) => ({ returning: () => [{ id, ...values }] }) }),
    };
    vi.mocked(getDb).mockReturnValue(db as unknown as ReturnType<typeof getDb>);
  });

  it("persists a scheduled delivery without disclosing the webhook in the response", async () => {
    const response = await POST(request({ productId, slackWebhookUrl: webhook }));
    expect(response.status).toBe(201);
    const json = await response.json();
    expect(json.schedule).toMatchObject({
      productId,
      cadence: "weekly",
      emailEnabled: true,
      slackWebhookUrl: "configured",
    });
    expect(Date.parse(json.schedule.nextRunAt)).toBeGreaterThan(Date.now());
    expect(send).not.toHaveBeenCalled();
  });

  it("queues a forced run with IDs only, and reports a queue failure", async () => {
    const run = () => PATCH(request({ triggerNow: true }, "PATCH"), context);
    const response = await run();
    expect(await response.json()).toMatchObject({
      triggeredEventIds: ["fixture"],
      schedule: { slackWebhookUrl: "configured" },
    });
    expect(send.mock.calls[0]![0].data).toEqual({ scheduleId: id, productId, force: true });
    send.mockRejectedValueOnce(new Error("offline"));
    expect((await run()).status).toBe(503);
  });

  it("rejects an empty channel selection on create or patch and requires the workspace owner", async () => {
    expect((await POST(request({ productId, emailEnabled: false }))).status).toBe(400);
    expect(
      (await PATCH(request({ emailEnabled: false, slackWebhookUrl: null }, "PATCH"), context))
        .status
    ).toBe(400);
    resolve.mockResolvedValue({ workspace, user: null });
    expect((await PATCH(request({ triggerNow: true }, "PATCH"), context)).status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });
});
