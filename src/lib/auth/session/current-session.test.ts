// @vitest-environment node

import { expect, layer } from "@effect/vitest";
import { DateTime, Effect, Option } from "effect";
import { authContext } from "void/auth";
import type { AuthState } from "void/auth";
import { CurrentSession } from "./current-session.ts";

const at = (iso: string) => DateTime.toDateUtc(DateTime.makeUnsafe(iso));

const SIGNED_IN = {
  session: {
    createdAt: at("2026-08-13T00:00:00Z"),
    expiresAt: at("2026-08-20T00:00:00Z"),
    id: "session-1",
    token: "token-1",
    updatedAt: at("2026-08-13T00:00:00Z"),
    userId: "user-1",
  },
  user: {
    createdAt: at("2026-08-13T00:00:00Z"),
    email: "user-1@example.com",
    emailVerified: true,
    id: "user-1",
    name: "Test User",
    updatedAt: at("2026-08-13T00:00:00Z"),
  },
} satisfies AuthState;

const readCaller = Effect.gen(function* () {
  const session = yield* CurrentSession;
  return yield* session.read;
});

layer(CurrentSession.layer)("CurrentSession", (it) => {
  it.effect(
    "should read the caller Void's auth middleware stored when the request is signed in",
    () =>
      Effect.gen(function* () {
        const context = yield* Effect.context<CurrentSession>();
        const run = Effect.runPromiseWith(context);

        const caller = yield* Effect.promise(() =>
          authContext.run({ state: SIGNED_IN, user: SIGNED_IN.user }, () =>
            run(readCaller)
          )
        );

        expect(caller).toStrictEqual(
          Option.some({ email: "user-1@example.com", id: "user-1" })
        );
      })
  );

  it.effect("should read nobody when the request carries no session", () =>
    Effect.gen(function* () {
      const caller = yield* readCaller;

      expect(caller).toStrictEqual(Option.none());
    })
  );
});
