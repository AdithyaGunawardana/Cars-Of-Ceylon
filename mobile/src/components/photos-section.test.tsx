import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { deletePhoto, finalizePhoto, requestPhotoUpload, updatePhotoCaption } from "@/lib/api";
import { uploadWithProgress } from "@/lib/upload";
import type { VehiclePhoto } from "@/lib/types";
import { PhotosSection } from "./photos-section";

jest.mock("@/lib/api", () => ({
  deletePhoto: jest.fn(),
  finalizePhoto: jest.fn(),
  requestPhotoUpload: jest.fn(),
  updatePhotoCaption: jest.fn(),
  hideContent: jest.fn(),
}));
jest.mock("@/lib/upload", () => ({ uploadWithProgress: jest.fn() }));
jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
const mockPerm = ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock;
const mockLaunch = ImagePicker.launchImageLibraryAsync as jest.Mock;
const mockRequest = requestPhotoUpload as jest.Mock;
const mockFinalize = finalizePhoto as jest.Mock;
const mockCaption = updatePhotoCaption as jest.Mock;
const mockDelete = deletePhoto as jest.Mock;
const mockUpload = uploadWithProgress as jest.Mock;

const photos: VehiclePhoto[] = [{ id: "p1", url: "https://cdn.example.com/a.jpg", caption: "Front view" }];

function setup(over: Partial<{ canManage: boolean; isModerator: boolean; photos: VehiclePhoto[] }> = {}) {
  const onChanged = jest.fn().mockResolvedValue(undefined);
  const utils = render(<PhotosSection vehicleId="v1" photos={photos} canManage isModerator={false} onChanged={onChanged} {...over} />);
  return { onChanged, utils };
}

beforeEach(() => {
  [mockPerm, mockLaunch, mockRequest, mockFinalize, mockCaption, mockDelete, mockUpload].forEach((m) => m.mockReset());
});

describe("PhotosSection", () => {
  it("shows an empty state", async () => {
    await setup({ photos: [] }).utils;
    expect(screen.getByText("No photos yet.")).toBeTruthy();
  });

  it("owner sees upload and caption controls", async () => {
    await setup().utils;
    expect(screen.getByText("Choose photo")).toBeTruthy();
    expect(screen.getByText("Front view")).toBeTruthy();
    expect(screen.getByText("Edit caption")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
  });

  it("non-owner sees photos without management controls", async () => {
    await setup({ canManage: false }).utils;
    expect(screen.getByText("Front view")).toBeTruthy();
    expect(screen.queryByText("Choose photo")).toBeNull();
    expect(screen.queryByText("Edit caption")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("moderator sees the hide control", async () => {
    await setup({ canManage: false, isModerator: true }).utils;
    expect(screen.getByText("Hide (moderator)")).toBeTruthy();
  });

  it("explains a denied library permission and does not open the picker", async () => {
    mockPerm.mockResolvedValue({ granted: false });
    await setup().utils;
    await fireEvent.press(screen.getByText("Choose photo"));
    expect(await screen.findByText("Photo library permission is required.")).toBeTruthy();
    expect(mockLaunch).not.toHaveBeenCalled();
  });

  it("requests an upload, transfers, finalizes with the trimmed caption and refreshes", async () => {
    mockPerm.mockResolvedValue({ granted: true });
    mockLaunch.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///a.jpg", mimeType: "image/png", fileName: "a.png", fileSize: 1234 }] });
    mockRequest.mockResolvedValue({ uploadUrl: "https://up.example.com/x", storageKey: "key-1" });
    mockUpload.mockReturnValue({ promise: Promise.resolve(), cancel: jest.fn() });
    mockFinalize.mockResolvedValue(undefined);
    const { onChanged, utils } = setup();
    await utils;
    await fireEvent.press(screen.getByText("Choose photo"));
    await fireEvent.changeText(await screen.findByPlaceholderText("Caption (optional)"), "  Rear  ");
    await fireEvent.press(screen.getByText("Upload photo"));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledWith("v1", { fileName: "a.png", fileType: "image/png", fileSize: 1234 }));
    expect(mockUpload).toHaveBeenCalledWith("https://up.example.com/x", "file:///a.jpg", "image/png", expect.any(Function));
    await waitFor(() => expect(mockFinalize).toHaveBeenCalledWith("v1", { storageKey: "key-1", caption: "Rear" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await screen.findByText("Photo uploaded.")).toBeTruthy();
  });

  it("reports an upload failure and finalizes nothing", async () => {
    mockPerm.mockResolvedValue({ granted: true });
    mockLaunch.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///a.jpg" }] });
    mockRequest.mockRejectedValue(new Error("Quota exceeded"));
    await setup().utils;
    await fireEvent.press(screen.getByText("Choose photo"));
    await fireEvent.press(await screen.findByText("Upload photo"));
    expect(await screen.findByText("Quota exceeded")).toBeTruthy();
    expect(mockFinalize).not.toHaveBeenCalled();
  });

  it("edits a caption via updatePhotoCaption, sending null when emptied", async () => {
    mockCaption.mockResolvedValue(undefined);
    const { onChanged, utils } = setup();
    await utils;
    await fireEvent.press(screen.getByText("Edit caption"));
    await fireEvent.changeText(screen.getByPlaceholderText("Caption"), "   ");
    await fireEvent.press(screen.getByText("Save caption"));
    await waitFor(() => expect(mockCaption).toHaveBeenCalledWith("v1", "p1", null));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("deletes only after confirming in the alert", async () => {
    mockDelete.mockResolvedValue(undefined);
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { onChanged, utils } = setup();
    await utils;
    await fireEvent.press(screen.getByText("Delete"));
    expect(mockDelete).not.toHaveBeenCalled();
    await alertSpy.mock.calls[0]![2]!.find((b) => b.text === "Delete")!.onPress!();
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith("v1", "p1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    alertSpy.mockRestore();
  });
});
