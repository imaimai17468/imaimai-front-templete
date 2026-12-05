import { describe, expect, it } from "vite-plus/test";
import {
  needsThemeNormalization,
  resolveThemeCycle,
  toggleLabel,
} from "./theme-cycle.ts";
import type { Theme } from "./theme-cycle.ts";

describe(resolveThemeCycle, () => {
  it.each([
    { label: "dark", stored: { theme: "dark" } },
    { label: "light", stored: { theme: "light" } },
    { label: "none", stored: {} },
  ])(
    "should default to light when not mounted and theme is $label",
    ({ stored }) => {
      expect(resolveThemeCycle(stored, false)).toStrictEqual({
        current: "light",
        next: "dark",
      });
    }
  );

  it.each([
    {
      current: "light",
      label: "light",
      next: "dark",
      stored: { theme: "light" },
    },
    {
      current: "dark",
      label: "dark",
      next: "light",
      stored: { theme: "dark" },
    },
  ])(
    "should toggle to $next when mounted and theme is $label",
    ({ stored, current, next }) => {
      expect(resolveThemeCycle(stored, true)).toStrictEqual({ current, next });
    }
  );

  it("should fall back to light when mounted and theme is none", () => {
    expect(resolveThemeCycle({}, true)).toStrictEqual({
      current: "light",
      next: "dark",
    });
  });

  it("should fall back to light when mounted and theme is unrecognized", () => {
    expect(resolveThemeCycle({ theme: "high-contrast" }, true)).toStrictEqual({
      current: "light",
      next: "dark",
    });
  });
});

describe(needsThemeNormalization, () => {
  it.each([
    { label: "none", stored: {} },
    { label: "light", stored: { theme: "light" } },
    { label: "dark", stored: { theme: "dark" } },
  ])("should return false when the theme is $label", ({ stored }) => {
    expect(needsThemeNormalization(stored)).toBeFalsy();
  });

  it.each([
    { label: "legacy system", stored: { theme: "system" } },
    { label: "unrecognized", stored: { theme: "high-contrast" } },
    { label: "empty string", stored: { theme: "" } },
    { label: "Object.prototype key", stored: { theme: "toString" } },
  ])(
    "should return true when the out-of-cycle theme is $label",
    ({ stored }) => {
      expect(needsThemeNormalization(stored)).toBeTruthy();
    }
  );
});

describe(toggleLabel, () => {
  it.each<{ current: Theme; label: string; mounted: boolean }>([
    { current: "light", label: "テーマを切り替え", mounted: false },
    { current: "dark", label: "テーマを切り替え", mounted: false },
    { current: "light", label: "ダークモードに切り替え", mounted: true },
    { current: "dark", label: "ライトモードに切り替え", mounted: true },
  ])(
    "should read $label when mounted is $mounted and the theme is $current",
    ({ current, label, mounted }) => {
      expect(toggleLabel(mounted, current)).toBe(label);
    }
  );
});
