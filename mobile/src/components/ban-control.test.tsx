import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { banUser } from "@/lib/api";
import { BanControl } from "./ban-control";

jest.mock("@/lib/api", () => ({ banUser: jest.fn() }));
const mockBan = banUser as jest.Mock;

beforeEach(() => mockBan.mockReset());

describe("BanControl", () => {
  it("offers both actions initially", async () => {
    await render(<BanControl userId="u1" userName="Nimal" />);
    expect(screen.getByText("Suspend user")).toBeTruthy();
    expect(screen.getByText("Lift suspension")).toBeTruthy();
  });

  it("requires a reason of 3+ characters before suspending", async () => {
    await render(<BanControl userId="u1" userName="Nimal" />);
    await fireEvent.press(screen.getByText("Suspend user"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason \(required/), " ab ");
    await fireEvent.press(screen.getByText("Suspend account"));
    expect(await screen.findByText("A reason is required to suspend an account.")).toBeTruthy();
    expect(mockBan).not.toHaveBeenCalled();
  });

  it("suspends with a trimmed reason and confirms", async () => {
    mockBan.mockResolvedValue(undefined);
    await render(<BanControl userId="u1" userName="Nimal" />);
    await fireEvent.press(screen.getByText("Suspend user"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason \(required/), "  spam  ");
    await fireEvent.press(screen.getByText("Suspend account"));
    await waitFor(() => expect(mockBan).toHaveBeenCalledWith("u1", { banned: true, reason: "spam" }));
    expect(await screen.findByText("Nimal was suspended.")).toBeTruthy();
    expect(screen.getByText("Suspend user")).toBeTruthy();
  });

  it("lifts a suspension without a note", async () => {
    mockBan.mockResolvedValue(undefined);
    await render(<BanControl userId="u1" userName="Nimal" />);
    await fireEvent.press(screen.getAllByText("Lift suspension")[0]!);
    await fireEvent.press(screen.getAllByText("Lift suspension").at(-1)!);
    await waitFor(() => expect(mockBan).toHaveBeenCalledWith("u1", { banned: false }));
    expect(await screen.findByText("Nimal's suspension was lifted.")).toBeTruthy();
  });

  it("shows the error when the API fails and Cancel returns to the actions", async () => {
    mockBan.mockRejectedValue(new Error("Already suspended"));
    await render(<BanControl userId="u1" userName="Nimal" />);
    await fireEvent.press(screen.getByText("Suspend user"));
    await fireEvent.changeText(screen.getByPlaceholderText(/Reason \(required/), "abuse");
    await fireEvent.press(screen.getByText("Suspend account"));
    expect(await screen.findByText("Already suspended")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel"));
    expect(screen.getByText("Suspend user")).toBeTruthy();
  });
});
