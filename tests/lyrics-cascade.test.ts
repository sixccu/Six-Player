import { describe, expect, it } from "vitest";
import { getLyricsCascadeDelay } from "../lib/lyrics-cascade";

describe("staggered lyrics entrance", () => {
  it("delays each upcoming line more than the one before it", () => {
    const delays = [1, 2, 3, 4, 5].map((distance) => getLyricsCascadeDelay(10 + distance, 10));
    expect(delays).toEqual([90, 180, 270, 360, 450]);
    expect(delays.every((delay, index) => index === 0 || delay > delays[index - 1])).toBe(true);
  });

  it("does not delay the active/past lines or lines outside the short cascade window", () => {
    expect(getLyricsCascadeDelay(10, 10)).toBe(0);
    expect(getLyricsCascadeDelay(9, 10)).toBe(0);
    expect(getLyricsCascadeDelay(16, 10)).toBe(0);
    expect(getLyricsCascadeDelay(-1, 10)).toBe(0);
  });
});
