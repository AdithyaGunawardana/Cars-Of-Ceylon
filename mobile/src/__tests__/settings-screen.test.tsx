import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { loadAccount, updateAccount } from "@/lib/api";
import AccountSettingsScreen from "@/app/account/settings";

jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  return { Link: ({ children }: { children: string }) => <Text>{children}</Text> };
});
jest.mock("expo-image-picker", () => ({}));
jest.mock("@/lib/session-context", () => ({ useSession: () => ({ session: { user: { id: "u1", role: "USER" } }, signOut: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  loadAccount: jest.fn(),
  updateAccount: jest.fn(),
  changePassword: jest.fn(),
  finalizeAvatar: jest.fn(),
  requestAvatarUpload: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
const mockLoad = loadAccount as jest.Mock;
const mockUpdate = updateAccount as jest.Mock;

const account = (profileVisibility?: "PUBLIC" | "PRIVATE") => ({
  id: "u1",
  name: "Nimal",
  email: "n@example.com",
  image: null,
  bio: null,
  emailVerified: true,
  profileVisibility,
});

beforeEach(() => {
  mockLoad.mockReset();
  mockUpdate.mockReset();
});

describe("Account settings privacy", () => {
  it("shows the explanation and reflects the current visibility", async () => {
    mockLoad.mockResolvedValue(account("PRIVATE"));
    await render(<AccountSettingsScreen />);
    expect(await screen.findByText(/Only people you approve can see your public vehicles, events and photos/)).toBeTruthy();
    expect(screen.getByText(/Switching back to public approves all pending requests/)).toBeTruthy();
    expect(screen.getByLabelText("Private account").props.value).toBe(true);
  });

  it("treats a missing profileVisibility as public", async () => {
    mockLoad.mockResolvedValue(account(undefined));
    await render(<AccountSettingsScreen />);
    await screen.findByText("Privacy");
    expect(screen.getByLabelText("Private account").props.value).toBe(false);
  });

  it("saves PRIVATE when switched on and confirms", async () => {
    mockLoad.mockResolvedValue(account("PUBLIC"));
    mockUpdate.mockResolvedValue(account("PRIVATE"));
    await render(<AccountSettingsScreen />);
    await fireEvent(await screen.findByLabelText("Private account"), "valueChange", true);
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ profileVisibility: "PRIVATE" }));
    expect(await screen.findByText("Your account is now private.")).toBeTruthy();
    expect(screen.getByLabelText("Private account").props.value).toBe(true);
  });

  it("shows an error and keeps the switch when saving fails", async () => {
    mockLoad.mockResolvedValue(account("PRIVATE"));
    mockUpdate.mockRejectedValue(new Error("Server down"));
    await render(<AccountSettingsScreen />);
    await fireEvent(await screen.findByLabelText("Private account"), "valueChange", false);
    expect(await screen.findByText("Server down")).toBeTruthy();
    expect(mockUpdate).toHaveBeenCalledWith({ profileVisibility: "PUBLIC" });
    expect(screen.getByLabelText("Private account").props.value).toBe(true);
  });
});
