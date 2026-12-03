import type { ActionResult } from "@void/react";

/** What the last submission left for the form to show. */
export type SaveState =
  | { readonly status: "clear" }
  | {
      readonly status: "failed";
      readonly message: string;
      /** What was typed, which the form shows again in place of the saved name. */
      readonly name: string;
    };

/** Nothing to show: no save has run, or the last one succeeded. */
export const CLEAR: SaveState = { status: "clear" };

/** A text field's value in a submitted form, or empty when it holds none. */
export const textField = (value: FormDataEntryValue | null): string => {
  if (value === null || value instanceof File) {
    return "";
  }
  return value;
};

/** What the profile action takes: the name, and the avatar when one is pending. */
export const profileData = (name: string, avatar: File | null) => {
  if (avatar === null) {
    return { name };
  }
  return { avatar, name };
};

/** The state an answered submission of `name` leaves. */
export const saveStateFrom = (
  result: ActionResult,
  name: string
): SaveState => {
  if (result.ok) {
    return CLEAR;
  }
  return { message: result.error.message, name, status: "failed" };
};

/**
 * The name the form shows: what was typed when the last save failed, so the
 * reset React runs after every form action does not throw it away.
 */
export const shownName = (state: SaveState, savedName: string): string => {
  if (state.status === "failed") {
    return state.name;
  }
  return savedName;
};
