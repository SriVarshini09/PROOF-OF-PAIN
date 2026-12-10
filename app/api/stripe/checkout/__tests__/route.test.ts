import { beforeEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();
const createCheckoutSessionMock = vi.fn();

vi.mock("@/lib/db/server", () => ({
  isSupabaseConfigured: () => true,
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: getUserMock,
    },
  }),
}));

vi.mock("@/lib/payments/stripe", () => ({
  createCheckoutSession: (...args: unknown[]) =>
    createCheckoutSessionMock(...args),
}));

import { POST } from "../route";

describe("POST /api/stripe/checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({
      data: { user: { id: "user-123", email: "founder@example.com" } },
    });
    createCheckoutSessionMock.mockResolvedValue({
      id: "cs_test_1",
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
    });
  });

  it("ignores spoofed Origin header and uses request URL origin", async () => {
    const req = new Request("https://proofofpain.app/api/stripe/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example.com",
      },
      body: JSON.stringify({ pack: "single" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(createCheckoutSessionMock).toHaveBeenCalledWith({
      userId: "user-123",
      userEmail: "founder@example.com",
      pack: "single",
      origin: "https://proofofpain.app",
    });
  });

  it("returns 400 for invalid pack values", async () => {
    const req = new Request("https://proofofpain.app/api/stripe/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pack: "ten" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(createCheckoutSessionMock).not.toHaveBeenCalled();
  });
});
