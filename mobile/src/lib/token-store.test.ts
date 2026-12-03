import * as SecureStore from "expo-secure-store";
import { clearStoredAuth, loadStoredAuth, saveStoredAuth, type StoredAuth } from "./token-store";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const store = SecureStore as jest.Mocked<typeof SecureStore>;
const auth = {
  refreshToken: "rt",
  refreshTokenExpiresAt: "2030-01-01T00:00:00Z",
  user: { id: "u1", email: "a@b.c" },
} as unknown as StoredAuth;

beforeEach(() => jest.resetAllMocks());

describe("token-store", () => {
  it("returns null when nothing is stored", async () => {
    store.getItemAsync.mockResolvedValue(null);
    expect(await loadStoredAuth()).toBeNull();
  });

  it("round-trips saved auth", async () => {
    await saveStoredAuth(auth);
    const [key, value] = store.setItemAsync.mock.calls[0];
    store.getItemAsync.mockResolvedValue(value);
    expect(key).toBe("cars-of-ceylon.auth.v1");
    expect(await loadStoredAuth()).toEqual(auth);
  });

  it("rejects malformed or incomplete payloads", async () => {
    store.getItemAsync.mockResolvedValue("not json");
    expect(await loadStoredAuth()).toBeNull();
    store.getItemAsync.mockResolvedValue(JSON.stringify({ refreshToken: 1, user: { id: "u" } }));
    expect(await loadStoredAuth()).toBeNull();
    store.getItemAsync.mockResolvedValue(JSON.stringify({ refreshToken: "x", user: {} }));
    expect(await loadStoredAuth()).toBeNull();
  });

  it("returns null when the keystore throws", async () => {
    store.getItemAsync.mockRejectedValue(new Error("locked"));
    expect(await loadStoredAuth()).toBeNull();
  });

  it("clears the key and swallows keystore errors", async () => {
    await clearStoredAuth();
    expect(store.deleteItemAsync).toHaveBeenCalledWith("cars-of-ceylon.auth.v1");
    store.deleteItemAsync.mockRejectedValue(new Error("x"));
    await expect(clearStoredAuth()).resolves.toBeUndefined();
  });
});
