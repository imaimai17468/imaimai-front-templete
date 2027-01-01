import { Option, Predicate } from "effect";
import type { UseThemeProps } from "next-themes";

export type Theme = "dark" | "light";

/** next-themes' persisted theme, which can hold a value outside `Theme`. */
type StoredTheme = Pick<UseThemeProps, "theme">;

const isTheme = (value: string): value is Theme =>
  value === "dark" || value === "light";

const NEXT = {
  dark: "light",
  light: "dark",
} satisfies Record<Theme, Theme>;

export interface ThemeCycle {
  current: Theme;
  next: Theme;
}

const resolveCurrentTheme = (stored: StoredTheme, mounted: boolean): Theme => {
  if (mounted) {
    return Option.fromNullishOr(stored.theme).pipe(
      Option.filter((theme) => isTheme(theme)),
      Option.getOrElse((): Theme => "light")
    );
  }

  return "light";
};

export const resolveThemeCycle = (
  stored: StoredTheme,
  mounted: boolean
): ThemeCycle => {
  const current = resolveCurrentTheme(stored, mounted);

  return { current, next: NEXT[current] };
};

const ACTION_LABELS = {
  dark: "ライトモードに切り替え",
  light: "ダークモードに切り替え",
} satisfies Record<Theme, string>;

export const toggleLabel = (mounted: boolean, current: Theme): string => {
  if (mounted) {
    return ACTION_LABELS[current];
  }

  return "テーマを切り替え";
};

export const needsThemeNormalization = (stored: StoredTheme): boolean =>
  Option.fromNullishOr(stored.theme).pipe(
    Option.exists(Predicate.not(isTheme))
  );
