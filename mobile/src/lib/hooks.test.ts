import { act, renderHook } from "@testing-library/react-native";
import { useDebouncedValue } from "./hooks";

describe("useDebouncedValue", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("returns the initial value immediately and the latest after the delay", async () => {
    const { result, rerender } = await renderHook(({ v }: { v: string }) => useDebouncedValue(v, 100), { initialProps: { v: "a" } });
    expect(result.current).toBe("a");
    await rerender({ v: "b" });
    await act(async () => { jest.advanceTimersByTime(99); });
    expect(result.current).toBe("a");
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(result.current).toBe("b");
  });

  it("restarts the timer when the value changes again", async () => {
    const { result, rerender } = await renderHook(({ v }: { v: string }) => useDebouncedValue(v, 100), { initialProps: { v: "a" } });
    await rerender({ v: "b" });
    await act(async () => { jest.advanceTimersByTime(60); });
    await rerender({ v: "c" });
    await act(async () => { jest.advanceTimersByTime(60); });
    expect(result.current).toBe("a");
    await act(async () => { jest.advanceTimersByTime(40); });
    expect(result.current).toBe("c");
  });
});
