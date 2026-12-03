import type { ActionResult } from "@void/react";
import { describe, expect, it } from "vite-plus/test";
import { VoidActionError } from "void/pages-client";
import {
  CLEAR,
  profileData,
  saveStateFrom,
  shownName,
  textField,
} from "./profile-submission.ts";

const AVATAR = new File([new Uint8Array([0x89])], "a.png", {
  type: "image/png",
});

const failedAction = (message: string) =>
  ({
    error: new VoidActionError({
      body: message,
      message,
      status: 422,
      statusText: "Unprocessable Content",
      url: "/profile",
    }),
    ok: false,
  }) satisfies ActionResult;

describe(textField, () => {
  it.each([
    ["a typed value", "New Name", "New Name"],
    ["no entry", null, ""],
    ["a file", AVATAR, ""],
  ])(
    "should read the text the field holds when it holds %s",
    (_label, value, text) => {
      expect(textField(value)).toBe(text);
    }
  );
});

describe(profileData, () => {
  it("should send the name alone when no avatar is pending", () => {
    expect(profileData("New Name", null)).toStrictEqual({ name: "New Name" });
  });

  it("should send the avatar beside the name when one is pending", () => {
    expect(profileData("New Name", AVATAR)).toStrictEqual({
      avatar: AVATAR,
      name: "New Name",
    });
  });
});

describe(saveStateFrom, () => {
  it("should report the save when the action succeeds", () => {
    expect(
      saveStateFrom({ ok: true, pageData: undefined }, "New Name")
    ).toStrictEqual({ status: "clear" });
  });

  it("should keep the action's message and the typed name when the action fails", () => {
    expect(
      saveStateFrom(failedAction("Unsupported image type"), "New Name")
    ).toStrictEqual({
      message: "Unsupported image type",
      name: "New Name",
      status: "failed",
    });
  });
});

describe(shownName, () => {
  it("should show the typed name when the last save failed", () => {
    expect(
      shownName(
        {
          message: "Failed to update profile",
          name: "Typed",
          status: "failed",
        },
        "Saved"
      )
    ).toBe("Typed");
  });

  it("should show the saved name when the last save did not fail", () => {
    expect(shownName(CLEAR, "Saved")).toBe("Saved");
  });
});
