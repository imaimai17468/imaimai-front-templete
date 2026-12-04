// @vitest-environment node

import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import type { UserWithEmail } from "@/shared/entities/user/user";
import { ABSENT_FIELD } from "@/shared/testing/absent-field";
import { currentUserOrNull, profilePageProps } from "./read.ts";

const SIGNED_IN_USER = {
  avatarUrl: ABSENT_FIELD,
  createdAt: "2026-08-13T00:00:00Z",
  email: "user-1@example.com",
  id: "user-1",
  name: "Test User",
  updatedAt: "2026-08-13T00:00:00Z",
} satisfies UserWithEmail;

const SIGNED_OUT = "redirect to /login";

const NOBODY = currentUserOrNull(Option.none());

describe(profilePageProps, () => {
  it("should hand the page the caller when the caller is signed in", () => {
    expect(profilePageProps(SIGNED_IN_USER, () => SIGNED_OUT)).toStrictEqual({
      user: SIGNED_IN_USER,
    });
  });

  it("should answer what the signed-out arm builds when nobody is signed in", () => {
    expect(profilePageProps(NOBODY, () => SIGNED_OUT)).toBe(SIGNED_OUT);
  });
});
