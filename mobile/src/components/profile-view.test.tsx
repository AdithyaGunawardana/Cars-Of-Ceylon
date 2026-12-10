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

function profile(isFollowing = false): Profile {
  return {
    user: { id: "u2", name: "Kamal", email: "kamal@example.com" },
    stats: { vehicleCount: 1, followerCount: 5, followingCount: 2 },
    relationship: { isSelf: false, isFollowing },
    vehicles: [{ id: "v1", uniqueIdentifier: "CHS-1", licensePlate: null, manufacturer: "Austin", model: "A40", year: 1960 }],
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
    mockFollow.mockResolvedValue(undefined);
    mockUnfollow.mockResolvedValue(undefined);
    await render(<ProfileView userId="u2" />);
    await fireEvent.press(await screen.findByText("Follow"));
    await waitFor(() => expect(mockFollow).toHaveBeenCalledWith("u2"));
    await fireEvent.press(await screen.findByText("Unfollow"));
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
});
