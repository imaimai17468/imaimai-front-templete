// @vitest-environment node

import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import type { UserWithEmail } from "@/entities/user/user";
import { currentUserOrNull } from "@/gateway/user/read";
import { ABSENT_FIELD } from "@/shared/testing/absent-field";
import { profilePageProps } from "./page-props.ts";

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
