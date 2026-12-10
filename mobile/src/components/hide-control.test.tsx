import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { hideContent } from "@/lib/api";
import { HideControl } from "./hide-control";

jest.mock("@/lib/api", () => ({ hideContent: jest.fn() }));
const mockHide = hideContent as jest.Mock;

beforeEach(() => mockHide.mockReset());

describe("HideControl", () => {
  it("labels the trigger by current state", async () => {
    const { rerender } = await render(<HideControl targetType="PHOTO" targetId="p1" hidden={false} onChanged={jest.fn()} />);
    expect(screen.getByText("Hide (moderator)")).toBeTruthy();
    await rerender(<HideControl targetType="PHOTO" targetId="p1" hidden onChanged={jest.fn()} />);
    expect(screen.getByText("Unhide (moderator)")).toBeTruthy();
  });

  it("requires a reason of 3+ characters", async () => {
    await render(<HideControl targetType="EVENT" targetId="e1" hidden={false} onChanged={jest.fn()} />);
    await fireEvent.press(screen.getByText("Hide (moderator)"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason/), "no");
    await fireEvent.press(screen.getByText("Hide"));
    expect(await screen.findByText("Give a reason (at least 3 characters).")).toBeTruthy();
    expect(mockHide).not.toHaveBeenCalled();
  });

  it("hides with a trimmed reason, then calls onChanged and closes", async () => {
    mockHide.mockResolvedValue(undefined);
    const onChanged = jest.fn();
    await render(<HideControl targetType="VEHICLE" targetId="v1" hidden={false} onChanged={onChanged} />);
    await fireEvent.press(screen.getByText("Hide (moderator)"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason/), " off topic ");
    await fireEvent.press(screen.getByText("Hide"));
    await waitFor(() => expect(mockHide).toHaveBeenCalledWith({ targetType: "VEHICLE", targetId: "v1", hidden: true, reason: "off topic" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Hide (moderator)")).toBeTruthy();
  });

  it("restores hidden content with hidden:false", async () => {
    mockHide.mockResolvedValue(undefined);
    await render(<HideControl targetType="PHOTO" targetId="p1" hidden onChanged={jest.fn()} />);
    await fireEvent.press(screen.getByText("Unhide (moderator)"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason/), "reviewed");
    await fireEvent.press(screen.getByText("Unhide"));
    await waitFor(() => expect(mockHide).toHaveBeenCalledWith({ targetType: "PHOTO", targetId: "p1", hidden: false, reason: "reviewed" }));
  });

  it("shows the API error and does not call onChanged", async () => {
    mockHide.mockRejectedValue(new Error("Forbidden"));
    const onChanged = jest.fn();
    await render(<HideControl targetType="PHOTO" targetId="p1" hidden={false} onChanged={onChanged} />);
    await fireEvent.press(screen.getByText("Hide (moderator)"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason/), "reason");
    await fireEvent.press(screen.getByText("Hide"));
    expect(await screen.findByText("Forbidden")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
