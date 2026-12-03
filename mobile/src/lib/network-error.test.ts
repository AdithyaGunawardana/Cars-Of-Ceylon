import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE, networkErrorMessage } from "./network-error";

describe("networkErrorMessage", () => {
  it("maps a fetch network failure to the offline text", () => {
    expect(networkErrorMessage(new TypeError("Network request failed"))).toBe(OFFLINE_MESSAGE);
    expect(networkErrorMessage("boom")).toBe(OFFLINE_MESSAGE);
    expect(networkErrorMessage(undefined)).toBe(OFFLINE_MESSAGE);
  });

  it("maps a timeout abort to the timeout text", () => {
    const abort = new Error("Aborted");
    abort.name = "AbortError";
    expect(networkErrorMessage(abort)).toBe(TIMEOUT_MESSAGE);
  });
});
