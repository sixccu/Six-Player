import { describe, expect, it } from "vitest";
import { getNextQueueIndex } from "../lib/playback-controls";

describe("playback queue controls", () => {
  it("returns the next and previous items in normal order", () => {
    expect(getNextQueueIndex(1, 4, 1, false)).toBe(2);
    expect(getNextQueueIndex(0, 4, -1, false)).toBe(3);
  });

  it("chooses a random forward item without immediately repeating the current item", () => {
    expect(getNextQueueIndex(2, 5, 1, true, () => 0)).toBe(0);
    expect(getNextQueueIndex(2, 5, 1, true, () => 0.999)).toBe(4);
  });

  it("keeps previous navigation deterministic while shuffle is enabled", () => {
    expect(getNextQueueIndex(2, 5, -1, true, () => 0.999)).toBe(1);
  });

  it("handles empty, one-item and out-of-range queues safely", () => {
    expect(getNextQueueIndex(0, 0, 1, true)).toBe(-1);
    expect(getNextQueueIndex(0, 1, 1, true)).toBe(0);
    expect(getNextQueueIndex(-1, 4, 1, false)).toBe(0);
  });
});
