import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { searchUsers } from "@/lib/api";
import type { UserSearchItem } from "@/lib/types";
import { PeopleSearch } from "./people-search";

let mockRole = "USER";
const mockPush = jest.fn();
jest.mock("@/lib/session-context", () => ({ useSession: () => ({ session: { user: { id: "me", role: mockRole } } }) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/api", () => ({ searchUsers: jest.fn() }));
const mockSearch = searchUsers as jest.Mock;

const user = (id: string, extra: Partial<UserSearchItem> = {}): UserSearchItem => ({ id, name: `User ${id}`, image: null, bio: null, vehicleCount: 2, followerCount: 1, ...extra });
const page = (items: UserSearchItem[], p = 1, totalPages = 1) => ({ items, pagination: { page: p, pageSize: 20, total: items.length, totalPages } });

// Real timers: the 350ms debounce is short and RNTL async helpers do not mix well with fake timers.
async function type(text: string) {
  await fireEvent.changeText(screen.getByLabelText("Search people by name"), text);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });
}

beforeEach(() => {
  mockRole = "USER";
  mockSearch.mockReset();
  mockPush.mockReset();
});

describe("PeopleSearch", () => {
  it("shows a hint and does not call the API under 2 characters", async () => {
    await render(<PeopleSearch toggle={null} />);
    await type("a");
    expect(screen.getByText(/at least 2 characters/)).toBeTruthy();
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("searches (debounced, trimmed), lists rows and opens the profile", async () => {
    mockSearch.mockResolvedValue(page([user("u1", { bio: "Loves Minors", image: "http://x/a.png" })]));
    await render(<PeopleSearch toggle={null} />);
    await type(" ann ");
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith({ q: "ann", page: 1, pageSize: 20 });
    expect(await screen.findByText("User u1")).toBeTruthy();
    expect(screen.getByText("Loves Minors")).toBeTruthy();
    expect(screen.getByText("2 vehicles • 1 follower")).toBeTruthy();
    expect(screen.getByLabelText("User u1 profile photo")).toBeTruthy();
    expect(screen.queryByText("Suspended")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /User u1/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/users/[id]", params: { id: "u1" } });
  });

  it("shows the empty state", async () => {
    mockSearch.mockResolvedValue(page([]));
    await render(<PeopleSearch toggle={null} />);
    await type("zz");
    expect(await screen.findByText("No people matched your search.")).toBeTruthy();
  });

  it("shows an error message", async () => {
    mockSearch.mockRejectedValue(new Error("boom"));
    await render(<PeopleSearch toggle={null} />);
    await type("zz");
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("loads more and appends the next page", async () => {
    mockSearch.mockResolvedValueOnce(page([user("u1")], 1, 2)).mockResolvedValueOnce(page([user("u2")], 2, 2));
    await render(<PeopleSearch toggle={null} />);
    await type("us");
    expect(await screen.findByText("User u1")).toBeTruthy();
    await fireEvent.press(screen.getByText("Load more"));
    expect(await screen.findByText("User u2")).toBeTruthy();
    expect(mockSearch).toHaveBeenLastCalledWith({ q: "us", page: 2, pageSize: 20 });
    expect(screen.getByText("User u1")).toBeTruthy();
    expect(screen.queryByText("Load more")).toBeNull();
  });

  it("shows email and Suspended only to moderators", async () => {
    mockRole = "MODERATOR";
    mockSearch.mockResolvedValue(page([user("u1", { email: "u1@example.com", banned: true })]));
    await render(<PeopleSearch toggle={null} />);
    await type("us");
    expect(await screen.findByText("u1@example.com")).toBeTruthy();
    expect(screen.getByText("Suspended")).toBeTruthy();
  });

  it("hides email for regular users even if present", async () => {
    mockSearch.mockResolvedValue(page([user("u1", { email: "u1@example.com" })]));
    await render(<PeopleSearch toggle={null} />);
    await type("us");
    await screen.findByText("User u1");
    expect(screen.queryByText("u1@example.com")).toBeNull();
  });
});
