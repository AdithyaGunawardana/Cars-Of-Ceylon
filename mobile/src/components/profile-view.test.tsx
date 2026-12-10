import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { followUser, loadProfile, unfollowUser } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { ProfileView } from "./profile-view";

let mockSession: { user: { id: string; role: string } } | null = null;
const mockPush = jest.fn();
jest.mock("@/lib/session-context", () => ({ useSession: () => ({ session: mockSession }) }));
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  return { Link: ({ children }: { children: string }) => <Text>{children}</Text>, useRouter: () => ({ push: mockPush }) };
});
jest.mock("@/lib/api", () => ({ loadProfile: jest.fn(), followUser: jest.fn(), unfollowUser: jest.fn(), banUser: jest.fn(), listOwnReports: jest.fn().mockResolvedValue({ items: [] }) }));
const mockLoad = loadProfile as jest.Mock;
const mockFollow = followUser as jest.Mock;
const mockUnfollow = unfollowUser as jest.Mock;

function profile(isFollowing = false, extra: Partial<Profile> = {}): Profile {
  return {
    user: { id: "u2", name: "Kamal", email: "kamal@example.com" },
    stats: { vehicleCount: 1, followerCount: 5, followingCount: 2 },
    relationship: { isSelf: false, isFollowing },
    vehicles: [{ id: "v1", uniqueIdentifier: "CHS-1", licensePlate: null, manufacturer: "Austin", model: "A40", year: 1960 }],
    ...extra,
  };
}

beforeEach(() => {
  mockSession = { user: { id: "u1", role: "USER" } };
  mockLoad.mockReset();
  mockFollow.mockReset();
  mockUnfollow.mockReset();
  mockPush.mockReset();
});

describe("ProfileView", () => {
  it("loads the profile for the given user and shows details and stats", async () => {
    mockLoad.mockResolvedValue(profile());
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Kamal")).toBeTruthy();
    expect(mockLoad).toHaveBeenCalledWith("u2");
    expect(screen.getByText("kamal@example.com")).toBeTruthy();
    expect(screen.getByText("Vehicles: 1")).toBeTruthy();
    expect(screen.getByText("Followers: 5")).toBeTruthy();
    expect(screen.getByText("Following: 2")).toBeTruthy();
    expect(screen.getByText("Austin A40")).toBeTruthy();
  });

  it("navigates to a vehicle when its card is pressed", async () => {
    mockLoad.mockResolvedValue(profile());
    await render(<ProfileView userId="u2" />);
    await fireEvent.press(await screen.findByText("Austin A40"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/vehicles/[id]", params: { id: "v1" } });
  });

  it("follows and unfollows another user", async () => {
    mockLoad.mockResolvedValue(profile(false));
    mockFollow.mockResolvedValue({ following: true, status: "ACCEPTED" });
    mockUnfollow.mockResolvedValue({ following: false, status: null });
    await render(<ProfileView userId="u2" />);
    await fireEvent.press(await screen.findByText("Follow"));
    await waitFor(() => expect(mockFollow).toHaveBeenCalledWith("u2"));
    await fireEvent.press(await screen.findByText("Following"));
    await waitFor(() => expect(mockUnfollow).toHaveBeenCalledWith("u2"));
    expect(await screen.findByText("Follow")).toBeTruthy();
  });

  it("shows no follow button and a settings link on your own profile", async () => {
    mockSession = { user: { id: "u2", role: "USER" } };
    mockLoad.mockResolvedValue(profile());
    await render(<ProfileView userId="u2" />);
    await screen.findByText("Kamal");
    expect(screen.queryByText("Follow")).toBeNull();
    expect(screen.getByText("Account settings")).toBeTruthy();
  });

  it("shows moderator actions only to moderators viewing someone else", async () => {
    mockLoad.mockResolvedValue(profile());
    const first = await render(<ProfileView userId="u2" />);
    await screen.findByText("Kamal");
    expect(screen.queryByText("Moderator actions")).toBeNull();
    await first.unmount();

    mockSession = { user: { id: "u1", role: "MODERATOR" } };
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Moderator actions")).toBeTruthy();
  });

  it("shows the error when loading fails", async () => {
    mockLoad.mockRejectedValue(new Error("Profile not found"));
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Profile not found")).toBeTruthy();
  });

  it("shows a follow error and keeps state", async () => {
    mockLoad.mockResolvedValue(profile(false));
    mockFollow.mockRejectedValue(new Error("Rate limited"));
    await render(<ProfileView userId="u2" />);
    await fireEvent.press(await screen.findByText("Follow"));
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    expect(screen.getByText("Follow")).toBeTruthy();
  });

  it("sends a follow request to a private account and shows Requested", async () => {
    const priv = profile(false, { locked: true, vehicles: [] });
    priv.user.profileVisibility = "PRIVATE";
    mockLoad.mockResolvedValue(priv);
    mockFollow.mockResolvedValue({ following: false, status: "PENDING" });
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Private account")).toBeTruthy();
    await fireEvent.press(await screen.findByText("Follow"));
    expect(await screen.findByText("Requested - tap to cancel")).toBeTruthy();
    expect(screen.queryByText("Following")).toBeNull();
  });

  it("cancels a pending request when Requested is pressed", async () => {
    const pending = profile(false, { locked: true, vehicles: [] });
    pending.user.profileVisibility = "PRIVATE";
    pending.relationship.followStatus = "PENDING";
    mockLoad.mockResolvedValue(pending);
    mockUnfollow.mockResolvedValue({ following: false, status: null });
    await render(<ProfileView userId="u2" />);
    await fireEvent.press(await screen.findByText("Requested - tap to cancel"));
    await waitFor(() => expect(mockUnfollow).toHaveBeenCalledWith("u2"));
    expect(await screen.findByText("Follow")).toBeTruthy();
  });

  it("shows Following from followStatus ACCEPTED", async () => {
    const accepted = profile(true);
    accepted.relationship.followStatus = "ACCEPTED";
    mockLoad.mockResolvedValue(accepted);
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Following")).toBeTruthy();
  });

  it("shows the header and counts but a notice instead of vehicles on a locked profile", async () => {
    const locked = profile(false, { locked: true, vehicles: [] });
    locked.user.profileVisibility = "PRIVATE";
    mockLoad.mockResolvedValue(locked);
    await render(<ProfileView userId="u2" />);
    expect(await screen.findByText("Kamal")).toBeTruthy();
    expect(screen.getByText("Followers: 5")).toBeTruthy();
    expect(screen.getByText("This account is private. Follow to see their vehicles.")).toBeTruthy();
    expect(screen.queryByText("Austin A40")).toBeNull();
  });

  it("shows no private notice or badge on a public profile", async () => {
    mockLoad.mockResolvedValue(profile());
    await render(<ProfileView userId="u2" />);
    await screen.findByText("Kamal");
    expect(screen.queryByText("Private account")).toBeNull();
    expect(screen.queryByText(/This account is private/)).toBeNull();
  });
});
