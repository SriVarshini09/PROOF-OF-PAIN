import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/turnstile", () => ({
  verifyTurnstileToken: vi.fn(),
}));

vi.mock("@/lib/services/redis", () => ({
  checkScanRateLimit: vi.fn(),
}));

import { POST as createScanPost } from "./route";
import { PATCH as updateProblemsPatch } from "./[id]/problems/route";
import { GET as exportScanGet } from "./[id]/export/route";
import { verifyTurnstileToken } from "@/lib/services/turnstile";
import { checkScanRateLimit } from "@/lib/services/redis";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("Scan API route validation & guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyTurnstileToken).mockResolvedValue({
      success: true,
      bypassed: true,
      errorCodes: [],
    });
    vi.mocked(checkScanRateLimit).mockResolvedValue({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60_000,
      mode: "noop",
    });
  });

  it("POST /api/scans returns 400 when neither url nor description is provided", async () => {
    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Validation failed");
  });

  it("POST /api/scans returns 400 when more than 5 competitors are submitted", async () => {
    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "A fast developer observability platform for edge functions.",
        competitors: Array.from({ length: 6 }, (_, i) => ({ name: `Comp ${i}` })),
      }),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(400);
  });

  it("POST /api/scans returns 403 when Turnstile fails", async () => {
    vi.mocked(verifyTurnstileToken).mockResolvedValueOnce({
      success: false,
      bypassed: false,
      errorCodes: ["invalid-input-response"],
    });

    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "A fast developer observability platform for edge functions.",
      }),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(403);
  });

  it("POST /api/scans returns 429 when Upstash rate limit is exceeded", async () => {
    vi.mocked(checkScanRateLimit).mockResolvedValueOnce({
      success: false,
      limit: 10,
      remaining: 0,
      reset: Date.now() + 30_000,
      mode: "upstash",
    });

    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "A fast developer observability platform for edge functions.",
      }),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(429);
  });

  it("POST /api/scans returns 400 for blocked social domains or SSRF loopback URLs", async () => {
    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://127.0.0.1:8080/internal" }),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(400);
  });

  it("PATCH /api/scans/[id]/problems rejects invalid UUID and invalid problem count", async () => {
    const badIdReq = new NextRequest("http://localhost:3000/api/scans/not-a-uuid/problems", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ problems: [] }),
    });
    const badIdRes = await updateProblemsPatch(badIdReq, {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(badIdRes.status).toBe(400);

    const emptyProblemsReq = new NextRequest(
      `http://localhost:3000/api/scans/${VALID_UUID}/problems`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problems: [] }),
      }
    );
    const emptyProblemsRes = await updateProblemsPatch(emptyProblemsReq, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(emptyProblemsRes.status).toBe(400);
  });

  it("GET /api/scans/[id]/export rejects unsupported export format", async () => {
    const req = new NextRequest(`http://localhost:3000/api/scans/${VALID_UUID}/export?format=xml`, {
      method: "GET",
    });
    const res = await exportScanGet(req, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(res.status).toBe(400);
  });
});
