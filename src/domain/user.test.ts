import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Option, Result, Schema, String } from "effect";
import { ABSENT_FIELD } from "@/shared/testing/absent-field";
import { validateStandard } from "@/shared/testing/standard-schema";
import {
  displayName,
  UpdateAvatarSchema,
  UpdateUserSchema,
  UserSchema,
  UserWithEmailSchema,
} from "./user.ts";

const validateUpdateUser = (input: { readonly name: string }) =>
  Effect.promise(() => validateStandard(UpdateUserSchema, input));

const decodeUser = Schema.decodeUnknownResult(UserSchema);
const decodeUserWithEmail = Schema.decodeUnknownResult(UserWithEmailSchema);
const decodeUpdateAvatar = Schema.decodeUnknownResult(UpdateAvatarSchema);

// The form reaches this schema through its Standard Schema view, so these
// tests read the result back the way react-hook-form's resolver does.
describe("UpdateUserSchema Standard Schema validation", () => {
  it.effect("should accept the name when it has the minimum length of 1", () =>
    Effect.gen(function* () {
      const result = yield* validateUpdateUser({ name: "a" });

      expect(result).toStrictEqual({ value: { name: "a" } });
    })
  );

  it.effect("should accept the name when it has the maximum length of 50", () =>
    Effect.gen(function* () {
      const name = String.repeat(50)("a");

      const result = yield* validateUpdateUser({ name });

      expect(result).toStrictEqual({ value: { name } });
    })
  );

  it.effect("should return the required message when the name is empty", () =>
    Effect.gen(function* () {
      const result = yield* validateUpdateUser({ name: "" });

      expect(result).toStrictEqual({
        issues: [{ message: "名前を入力してください", path: ["name"] }],
      });
    })
  );

  it.effect(
    "should return the length message when the name has 51 characters",
    () =>
      Effect.gen(function* () {
        const result = yield* validateUpdateUser({
          name: String.repeat(51)("a"),
        });

        expect(result).toStrictEqual({
          issues: [
            { message: "名前は 50 文字以内にしてください", path: ["name"] },
          ],
        });
      })
  );
});

const base = {
  avatarUrl: ABSENT_FIELD,
  createdAt: "2026-01-01T00:00:00Z",
  id: "user_1",
  name: ABSENT_FIELD,
  updatedAt: "2026-01-02T00:00:00Z",
};

describe("UserSchema decoding", () => {
  it("should turn both instants into DateTime.Utc when the payload is well-formed", () => {
    const result = decodeUser(base);

    expect(result).toStrictEqual(
      Result.succeed({
        avatarUrl: Option.none(),
        createdAt: DateTime.makeUnsafe("2026-01-01T00:00:00.000Z"),
        id: "user_1",
        name: Option.none(),
        updatedAt: DateTime.makeUnsafe("2026-01-02T00:00:00.000Z"),
      })
    );
  });

  it("should reject the user when a required field is missing", () => {
    const { id: _id, ...withoutId } = base;

    const result = decodeUser(withoutId);

    expect(Result.isFailure(result)).toBeTruthy();
  });

  it("should reject the user when createdAt is not a date", () => {
    const result = decodeUser({ ...base, createdAt: "not-a-date" });

    expect(Result.isFailure(result)).toBeTruthy();
  });

  it("should reject the user when updatedAt is not a date", () => {
    const result = decodeUser({ ...base, updatedAt: "not-a-date" });

    expect(Result.isFailure(result)).toBeTruthy();
  });
});

describe("UserWithEmailSchema decoding", () => {
  it("should carry the email alongside both instants when the email is well-formed", () => {
    const result = decodeUserWithEmail({ ...base, email: "a@example.com" });

    expect(result).toStrictEqual(
      Result.succeed({
        avatarUrl: Option.none(),
        createdAt: DateTime.makeUnsafe("2026-01-01T00:00:00.000Z"),
        email: "a@example.com",
        id: "user_1",
        name: Option.none(),
        updatedAt: DateTime.makeUnsafe("2026-01-02T00:00:00.000Z"),
      })
    );
  });

  it("should report that an email address was expected when the email is malformed", () => {
    const result = decodeUserWithEmail({ ...base, email: "not-an-email" });

    expect(Result.isFailure(result) && result.failure.message).toBe(
      'Expected an email address\n  at ["email"]'
    );
  });

  // The cases follow what the HTML Standard's `input type=email` accepts.
  it.each([
    ["a domain of one label", "a@localhost"],
    ["a one-character first label", "a@b.com"],
    ["a two-character first label", "a@ab.com"],
    ["a one-character last label", "a@example.c"],
    ["a two-character last label", "a@example.co"],
  ])("should accept the email when it has %s", (_label, email) => {
    const result = decodeUserWithEmail({ ...base, email });

    expect(Result.isSuccess(result)).toBeTruthy();
  });

  it.each([
    ["a space in the local part", "a b@example.com"],
    ["text after the domain", "a@example.com!"],
    ["a first label that starts with a hyphen", "a@-example.com"],
    ["a first label that ends with a hyphen", "a@example-.com"],
    ["an underscore in the first label", "a@ex_ample.com"],
    ["a last label that starts with a hyphen", "a@example.-com"],
    ["a last label that ends with a hyphen", "a@example.com-"],
    ["an underscore in the last label", "a@example.c_m"],
  ])("should reject the email when it has %s", (_label, email) => {
    const result = decodeUserWithEmail({ ...base, email });

    expect(Result.isFailure(result)).toBeTruthy();
  });
});

describe(displayName, () => {
  it("should fall back to ユーザー when the row holds no name", () => {
    const result = displayName(ABSENT_FIELD);

    expect(result).toBe("ユーザー");
  });

  it("should fall back to ユーザー when the name was cleared to an empty string", () => {
    const result = displayName("");

    expect(result).toBe("ユーザー");
  });

  it("should return the name when the row holds one", () => {
    const result = displayName("Alice");

    expect(result).toBe("Alice");
  });
});

describe("UpdateAvatarSchema decoding", () => {
  it("should turn avatarUrl into a URL when the payload holds an absolute one", () => {
    const result = decodeUpdateAvatar({
      avatarUrl: "https://example.com/a.png",
    });

    expect(result).toStrictEqual(
      Result.succeed({ avatarUrl: new URL("https://example.com/a.png") })
    );
  });

  it("should reject the payload when avatarUrl is not a URL", () => {
    const result = decodeUpdateAvatar({ avatarUrl: "not-a-url" });

    expect(Result.isFailure(result)).toBeTruthy();
  });
});
