// @vitest-environment node

import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { serveAvatar } from "./read.ts";

const avatarRequest = (method: "GET") =>
  new Request("http://localhost/api/avatars?key=user-1/avatar.png", {
    method,
  });

const answer = (method: "GET") =>
  Effect.promise(() => serveAvatar(avatarRequest(method))).pipe(
    Effect.flatMap((response) =>
      Effect.promise(() => response.text()).pipe(
        Effect.map((body) => ({ body, status: response.status }))
      )
    )
  );

// Outside a request Void's auth middleware has stored no session, which is
// what a signed-out request reads.
layer(Layer.empty)("serveAvatar for a signed-out request", (it) => {
  it.effect(
    "should answer the JSON 401 with its body when the request is a GET",
    () =>
      Effect.gen(function* () {
        const answered = yield* answer("GET");

        expect(answered).toStrictEqual({
          body: '{"error":"Unauthorized"}',
          status: 401,
        });
      })
  );
});
