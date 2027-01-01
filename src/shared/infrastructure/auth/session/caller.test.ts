import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { ABSENT_FIELD } from "@/shared/testing/absent-field";
import type { Caller } from "./caller.ts";
import { pickCaller, pickUser } from "./caller.ts";

describe(pickUser, () => {
  it("should return the user when the session carries one", () => {
    const session = Option.some({ user: { id: "user-id" } });

    const user = pickUser(session);

    expect(user).toStrictEqual(Option.some({ id: "user-id" }));
  });

  it("should return none when the session is absent", () => {
    const session = Option.none<{ user: { id: string } }>();

    const user = pickUser(session);

    expect(user).toStrictEqual(Option.none());
  });

  it("should return none when the session carries no user", () => {
    const session = Option.some<{ user: { id: string } | typeof ABSENT_FIELD }>(
      {
        user: ABSENT_FIELD,
      }
    );

    const user = pickUser(session);

    expect(user).toStrictEqual(Option.none());
  });
});

describe(pickCaller, () => {
  it("should keep the address and the id in their own fields when a user is signed in", () => {
    const user = Option.some({ email: "user-1@example.com", id: "user-1" });

    const caller = pickCaller(user);

    expect(caller).toStrictEqual(
      Option.some({ email: "user-1@example.com", id: "user-1" })
    );
  });

  it("should drop a field the caller does not carry when the session user has one", () => {
    const user = Option.some({
      email: "user-1@example.com",
      id: "user-1",
      name: "Test User",
    });

    const caller = pickCaller(user);

    expect(caller).toStrictEqual(
      Option.some({ email: "user-1@example.com", id: "user-1" })
    );
  });

  it("should return none when no user is signed in", () => {
    const user = Option.none<Caller>();

    const caller = pickCaller(user);

    expect(caller).toStrictEqual(Option.none());
  });
});
