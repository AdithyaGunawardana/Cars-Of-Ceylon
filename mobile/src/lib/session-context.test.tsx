import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ApiError, refreshSession, setSignedOutHandler, signInWithPassword, signOutDevice } from "./api-client";
import { registerAndSignIn } from "./api";
import { SessionProvider, useSession } from "./session-context";
import { loadStoredAuth } from "./token-store";

jest.mock("./api-client", () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message = "err") {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    refreshSession: jest.fn(),
    setSignedOutHandler: jest.fn(),
    signInWithPassword: jest.fn(),
    signOutDevice: jest.fn(),
  };
});
jest.mock("./api", () => ({ registerAndSignIn: jest.fn() }));
jest.mock("./token-store", () => ({ loadStoredAuth: jest.fn() }));

const m = {
  load: loadStoredAuth as jest.Mock,
  refresh: refreshSession as jest.Mock,
  signIn: signInWithPassword as jest.Mock,
  signOut: signOutDevice as jest.Mock,
  register: registerAndSignIn as jest.Mock,
  handler: setSignedOutHandler as jest.Mock,
};
const wrapper = ({ children }: { children: ReactNode }) => <SessionProvider>{children}</SessionProvider>;
const user = (id: string) => ({ id }) as never;

beforeEach(() => jest.resetAllMocks());

describe("SessionProvider", () => {
  it("finishes loading signed out when nothing is stored", async () => {
    m.load.mockResolvedValue(null);
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.session).toBeNull();
  });

  it("restores the cached user then replaces it with the refreshed one", async () => {
    m.load.mockResolvedValue({ user: user("cached") });
    m.refresh.mockResolvedValue(user("fresh"));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.session).toEqual({ user: user("fresh") });
  });

  it("stays signed in with the cached user when refresh fails offline", async () => {
    m.load.mockResolvedValue({ user: user("cached") });
    m.refresh.mockRejectedValue(new ApiError(0 as never, "offline" as never));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.session).toEqual({ user: user("cached") });
  });

  it("signs out when the signed-out handler fires", async () => {
    m.load.mockResolvedValue({ user: user("cached") });
    m.refresh.mockResolvedValue(user("fresh"));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const handler = m.handler.mock.calls[0][0] as () => void;
    await act(async () => handler());
    expect(result.current.session).toBeNull();
  });

  it("signIn, register and signOut transition the session", async () => {
    m.load.mockResolvedValue(null);
    m.signIn.mockResolvedValue(user("a"));
    m.register.mockResolvedValue(user("b"));
    m.signOut.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.signIn("e", "p"));
    expect(m.signIn).toHaveBeenCalledWith("e", "p");
    expect(result.current.session).toEqual({ user: user("a") });

    await act(() => result.current.register("n", "e", "p"));
    expect(m.register).toHaveBeenCalledWith("n", "e", "p");
    expect(result.current.session).toEqual({ user: user("b") });

    await act(() => result.current.signOut());
    expect(m.signOut).toHaveBeenCalled();
    expect(result.current.session).toBeNull();
  });

  it("keeps the session unchanged when signIn rejects", async () => {
    m.load.mockResolvedValue(null);
    m.signIn.mockRejectedValue(new Error("bad"));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await expect(act(() => result.current.signIn("e", "p"))).rejects.toThrow("bad");
    expect(result.current.session).toBeNull();
  });

  it("useSession throws outside the provider", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(renderHook(() => useSession())).rejects.toThrow(/SessionProvider/);
  });
});
