// @vitest-environment node

import { expect, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { readUserRow } from "@/data/user/persistence";
import { insertUser } from "@/data/user/testing/users";
import { LocalBindings } from "@/shared/testing/local-bindings";
import { UserNames } from "./update.server.ts";

const WRITTEN_AT = DateTime.makeUnsafe("2026-08-13T00:00:00.000Z");

const storedName = (id: string) =>
  readUserRow(id).pipe(Effect.map(Option.map((row) => row.name)));

layer(Layer.mergeAll(LocalBindings.layer, UserNames.layer), {
  timeout: 30_000,
})("UserNames against a local D1", (it) => {
  it.effect(
    "should store the name on the caller's row and count that one row",
    () =>
      Effect.gen(function* () {
        const { within } = yield* LocalBindings;
        const names = yield* UserNames;
        yield* within(insertUser("named-user"));

        const rowsTouched = yield* within(
          names.set("named-user", "After", WRITTEN_AT)
        );

        const stored = yield* within(storedName("named-user"));

        expect({ rowsTouched, stored }).toStrictEqual({
          rowsTouched: 1,
          stored: Option.some("After"),
        });
      })
  );
});
