import { render, screen } from "@testing-library/react-native";
import { PrimaryButton, TabButton } from "@/components/ui";

describe("shared buttons", () => {
  it("exposes the button role and enabled state", async () => {
    await render(<PrimaryButton label="Save" onPress={jest.fn()} />);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
  });

  it("exposes the disabled state", async () => {
    await render(<PrimaryButton label="Save" onPress={jest.fn()} disabled />);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  });

  it("exposes selected state on tab buttons", async () => {
    await render(<TabButton active label="Mine" onPress={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Mine" }).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
  });
});
