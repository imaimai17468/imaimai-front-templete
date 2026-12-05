import { describe, expect, it } from "vite-plus/test";
import { avatarSizeVerdict } from "./avatar-size.ts";

describe(avatarSizeVerdict, () => {
  const fiveMiB = 5_242_880;

  it.each([
    ["zero bytes", 0],
    ["negative size", -1],
  ])("should return empty when the size is %s", (_label, size) => {
    expect(avatarSizeVerdict(size)).toBe("empty");
  });

  it.each([
    ["one byte over 5 MiB", fiveMiB + 1],
    ["far over 5 MiB", fiveMiB * 10],
  ])("should return too-large when the size is %s", (_label, size) => {
    expect(avatarSizeVerdict(size)).toBe("too-large");
  });

  it.each([
    ["the smallest non-empty size", 1],
    ["exactly 5 MiB", fiveMiB],
  ])("should return accepted when the size is %s", (_label, size) => {
    expect(avatarSizeVerdict(size)).toBe("accepted");
  });
});
