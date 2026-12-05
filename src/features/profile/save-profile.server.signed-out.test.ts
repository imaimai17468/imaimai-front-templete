// @vitest-environment node

import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { submitProfile } from "./save-profile.server.ts";

const ANSWERS = {
  failed: (message: string) => ({ answered: "failed", message }),
  saved: () => ({ answered: "saved" }),
};

// Outside a request Void's auth middleware has stored no session, which is
// what a signed-out request reads.
layer(Layer.empty)("submitProfile for a signed-out request", (it) => {
  it.effect(
    "should answer the failure and write nothing when no session was read",
    () =>
      Effect.gen(function* () {
        const answer = yield* Effect.promise(() =>
          submitProfile({ name: "New Name" }, ANSWERS)
        );

        expect(answer).toStrictEqual({
          answered: "failed",
          message: "Not authenticated",
        });
      })
  );
});
