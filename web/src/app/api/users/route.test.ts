import { beforeEach, describe, expect, it, vi } from "vitest";
import { userSearchWireSchema } from "@/lib/contracts/response-schemas";

vi.mock("@/lib/user-search", () => ({
  getSearchViewerFromSession: vi.fn(),
  searchUsers: vi.fn(),
}));

import { resetRateLimits } from "@/lib/rate-limit";
import { getSearchViewerFromSession, searchUsers } from "@/lib/user-search";
import { GET } from "./route";

const empty = { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };

function get(query: string, headers: Record<string, string> = {}) {
  return GET(new Request(`http://localhost/api/users?${query}`, { headers }));
}

describe("GET /api/users", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetRateLimits();
    vi.mocked(getSearchViewerFromSession).mockResolvedValue(null);
    vi.mocked(searchUsers).mockResolvedValue(empty as never);
  });

  it("rejects missing, too short and too long queries", async () => {
    for (const query of ["", "q=a", "q=%20a%20", `q=${"x".repeat(101)}`, "q=ab&page=0", "q=ab&pageSize=51"]) {
      const response = await get(query);
      expect(response.status, query).toBe(400);
      expect((await response.json()).error).toBe("Invalid query parameters");
    }
    expect(searchUsers).not.toHaveBeenCalled();
  });

  it("trims q, applies defaults and returns the wire shape", async () => {
    const response = await get("q=%20ann%20");
    expect(response.status).toBe(200);
    expect(userSearchWireSchema.safeParse(await response.json()).success).toBe(true);
    expect(searchUsers).toHaveBeenCalledWith({ q: "ann", page: 1, pageSize: 20 }, null);
  });

  it("passes the moderator viewer through", async () => {
    vi.mocked(getSearchViewerFromSession).mockResolvedValue({ id: "m", moderator: true });
    await get("q=ann&page=2&pageSize=5");
    expect(searchUsers).toHaveBeenCalledWith({ q: "ann", page: 2, pageSize: 5 }, { id: "m", moderator: true });
  });

  it("rate limits per client IP", async () => {
    let status = 200;
    for (let i = 0; i < 121; i++) status = (await get("q=ann", { "x-forwarded-for": "9.9.9.9" })).status;
    expect(status).toBe(429);
    expect((await get("q=ann", { "x-forwarded-for": "8.8.8.8" })).status).toBe(200);
  });
});
