import { Alert } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createVehicleEvent, deleteVehicleEvent, updateVehicleEvent } from "@/lib/api";
import type { VehicleEvent } from "@/lib/types";
import { TimelineSection } from "./timeline-section";

jest.mock("@/lib/api", () => ({
  createVehicleEvent: jest.fn(),
  updateVehicleEvent: jest.fn(),
  deleteVehicleEvent: jest.fn(),
  hideContent: jest.fn(),
}));
const mockCreate = createVehicleEvent as jest.Mock;
const mockUpdate = updateVehicleEvent as jest.Mock;
const mockDelete = deleteVehicleEvent as jest.Mock;

const events: VehicleEvent[] = [{ id: "e1", type: "NOTE", title: "Repainted", details: "Fresh coat", sourceUrl: null }];

function setup(over: Partial<{ canManage: boolean; isModerator: boolean; events: VehicleEvent[] }> = {}) {
  const onChanged = jest.fn().mockResolvedValue(undefined);
  const utils = render(<TimelineSection vehicleId="v1" events={events} canManage isModerator={false} onChanged={onChanged} {...over} />);
  return { onChanged, utils };
}

beforeEach(() => {
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockDelete.mockReset();
});

describe("TimelineSection", () => {
  it("shows an empty state", async () => {
    await setup({ events: [] }).utils;
    expect(screen.getByText("No events recorded yet.")).toBeTruthy();
  });

  it("owner sees add form and per-event Edit/Delete", async () => {
    await setup().utils;
    expect(screen.getByText("Add event")).toBeTruthy();
    expect(screen.getByText("Repainted")).toBeTruthy();
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
    expect(screen.queryByText("Hide (moderator)")).toBeNull();
  });

  it("non-owner sees events but no controls", async () => {
    await setup({ canManage: false }).utils;
    expect(screen.getByText("Repainted")).toBeTruthy();
    expect(screen.queryByText("Add event")).toBeNull();
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("moderator sees the hide control", async () => {
    await setup({ canManage: false, isModerator: true }).utils;
    expect(screen.getByText("Hide (moderator)")).toBeTruthy();
  });

  it("validates title and source link before calling the API", async () => {
    await setup().utils;
    await fireEvent.press(screen.getByText("Add event"));
    expect(await screen.findByText("Title must be 2-140 characters.")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Title"), "Bought");
    await fireEvent.changeText(screen.getByPlaceholderText("Source link (optional)"), "ftp://x");
    await fireEvent.press(screen.getByText("Add event"));
    expect(await screen.findByText("Source link must start with http:// or https://")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("creates an event with trimmed fields and refreshes", async () => {
    mockCreate.mockResolvedValue(undefined);
    const { onChanged, utils } = setup();
    await utils;
    await fireEvent.changeText(screen.getByPlaceholderText("Title"), "  Bought  ");
    await fireEvent.changeText(screen.getByPlaceholderText("Source link (optional)"), "https://example.com/a");
    await fireEvent.press(screen.getByText("Add event"));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith("v1", { type: "NOTE", title: "Bought", details: null, sourceUrl: "https://example.com/a" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await screen.findByText("Event added.")).toBeTruthy();
  });

  it("edits an event and saves via updateVehicleEvent", async () => {
    mockUpdate.mockResolvedValue(undefined);
    await setup().utils;
    await fireEvent.press(screen.getByText("Edit"));
    const titles = screen.getAllByPlaceholderText("Title");
    await fireEvent.changeText(titles.at(-1)!, "Repainted red");
    await fireEvent.press(screen.getByText("Save event"));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith("v1", "e1", { type: "NOTE", title: "Repainted red", details: "Fresh coat", sourceUrl: null }));
    expect(await screen.findByText("Event updated.")).toBeTruthy();
  });

  it("deletes only after the confirm alert's Delete button", async () => {
    mockDelete.mockResolvedValue(undefined);
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { onChanged, utils } = setup();
    await utils;
    await fireEvent.press(screen.getByText("Delete"));
    expect(mockDelete).not.toHaveBeenCalled();
    const buttons = alertSpy.mock.calls[0]![2]!;
    buttons.find((b) => b.text === "Delete")!.onPress!();
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith("v1", "e1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    alertSpy.mockRestore();
  });

  it("surfaces API errors", async () => {
    mockCreate.mockRejectedValue(new Error("Server said no"));
    await setup().utils;
    await fireEvent.changeText(screen.getByPlaceholderText("Title"), "Bought");
    await fireEvent.press(screen.getByText("Add event"));
    expect(await screen.findByText("Server said no")).toBeTruthy();
  });
});
