import { describe, expect, it } from "vitest";
import {
  followErrorMessage,
  followRequestActionRequest,
  followView,
  pendingRequestsLabel,
  statusFromFollowResponse,
  visibilityPatchBody,
  visibilitySavedMessage,
} from "./follow-ui";

describe("follow-ui", () => {
  it("maps each status to a label, pressed state and request method", () => {
    expect(followView("NONE")).toMatchObject({ label: "Follow", pressed: false, method: "POST" });
    expect(followView("PENDING")).toMatchObject({ label: "Requested - tap to cancel", pressed: false, method: "DELETE" });
    expect(followView("ACCEPTED")).toMatchObject({ label: "Following", pressed: true, method: "DELETE" });
  });

  it("reads the new status from the follow response", () => {
    expect(statusFromFollowResponse({ following: true, status: "ACCEPTED" })).toBe("ACCEPTED");
    expect(statusFromFollowResponse({ following: false, status: "PENDING" })).toBe("PENDING");
    expect(statusFromFollowResponse({ following: false, status: null })).toBe("NONE");
    expect(statusFromFollowResponse(null)).toBe("NONE");
  });

  it("maps errors, including the 429 retry hint", () => {
    expect(followErrorMessage(429, null, "12")).toBe("Too many requests. Try again in 12 seconds.");
    expect(followErrorMessage(429, null, null)).toBe("Too many requests. Please try again later.");
    expect(followErrorMessage(401)).toMatch(/sign in/i);
    expect(followErrorMessage(404)).toBe("That request no longer exists.");
    expect(followErrorMessage(500, "Boom")).toBe("Boom");
    expect(followErrorMessage(500)).toBe("Something went wrong. Please try again.");
  });

  it("builds the accept/decline request", () => {
    const req = followRequestActionRequest("u 1", "accept");
    expect(req.url).toBe("/api/account/follow-requests/u%201");
    expect(req.init.method).toBe("PATCH");
    expect(JSON.parse(req.init.body)).toEqual({ action: "accept" });
  });

  it("builds the visibility body and messages", () => {
    expect(visibilityPatchBody(true)).toEqual({ profileVisibility: "PRIVATE" });
    expect(visibilityPatchBody(false)).toEqual({ profileVisibility: "PUBLIC" });
    expect(visibilitySavedMessage(true)).toMatch(/private/);
    expect(visibilitySavedMessage(false)).toMatch(/approved/);
  });

  it("labels the pending count", () => {
    expect(pendingRequestsLabel(0)).toBe("Follow requests");
    expect(pendingRequestsLabel(3)).toBe("Follow requests (3 pending)");
  });
});
