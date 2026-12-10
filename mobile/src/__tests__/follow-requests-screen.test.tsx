import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { listFollowRequests, respondToFollowRequest } from "@/lib/api";
import FollowRequestsScreen from "@/app/account/follow-requests";

jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  return { Link: ({ children }: { children: string }) => <Text>{children}</Text> };
});
jest.mock("@/lib/api", () => ({ listFollowRequests: jest.fn(), respondToFollowRequest: jest.fn() }));
const mockList = listFollowRequests as jest.Mock;
const mockRespond = respondToFollowRequest as jest.Mock;

const row = (id: string) => ({ followerId: id, name: `Name ${id}`, image: null, createdAt: "2026-01-02T00:00:00.000Z" });
const page = (items: ReturnType<typeof row>[], p = 1, totalPages = 1) => ({
  items,
  pagination: { page: p, pageSize: 20, total: items.length, totalPages },
  pendingCount: items.length,
});

beforeEach(() => {
  mockList.mockReset();
  mockRespond.mockReset();
});

describe("FollowRequestsScreen", () => {
  it("lists requests and removes a row on accept", async () => {
    mockList.mockResolvedValue(page([row("a"), row("b")]));
    mockRespond.mockResolvedValue({ ok: true });
    await render(<FollowRequestsScreen />);
    expect(await screen.findByText("Name a")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Accept request from Name a" }));
    await waitFor(() => expect(mockRespond).toHaveBeenCalledWith("a", "accept"));
    await waitFor(() => expect(screen.queryByText("Name a")).toBeNull());
    expect(screen.getByText("Name b")).toBeTruthy();
  });

  it("removes a row on decline", async () => {
    mockList.mockResolvedValue(page([row("a")]));
    mockRespond.mockResolvedValue({ ok: true });
    await render(<FollowRequestsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Decline request from Name a" }));
    await waitFor(() => expect(mockRespond).toHaveBeenCalledWith("a", "decline"));
    expect(await screen.findByText("No pending requests")).toBeTruthy();
  });

  it("keeps the row and shows the error when the action fails, and disables buttons while in flight", async () => {
    mockList.mockResolvedValue(page([row("a")]));
    let reject: (e: Error) => void = () => undefined;
    mockRespond.mockReturnValue(new Promise((_, r) => (reject = r)));
    await render(<FollowRequestsScreen />);
    const accept = await screen.findByRole("button", { name: "Accept request from Name a" });
    void fireEvent.press(accept);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Decline request from Name a" }).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true })),
    );
    reject(new Error("Rate limited"));
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    expect(screen.getByText("Name a")).toBeTruthy();
  });

  it("shows the empty state", async () => {
    mockList.mockResolvedValue(page([]));
    await render(<FollowRequestsScreen />);
    expect(await screen.findByText("No pending requests")).toBeTruthy();
  });

  it("shows a load error", async () => {
    mockList.mockRejectedValue(new Error("Boom"));
    await render(<FollowRequestsScreen />);
    expect(await screen.findByText("Boom")).toBeTruthy();
  });

  it("loads more pages and appends them", async () => {
    mockList.mockResolvedValueOnce(page([row("a")], 1, 2)).mockResolvedValueOnce(page([row("b")], 2, 2));
    await render(<FollowRequestsScreen />);
    await fireEvent.press(await screen.findByText("Load more"));
    expect(await screen.findByText("Name b")).toBeTruthy();
    expect(screen.getByText("Name a")).toBeTruthy();
    expect(mockList).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 });
    expect(screen.queryByText("Load more")).toBeNull();
  });
});
