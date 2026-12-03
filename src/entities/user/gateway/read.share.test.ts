// @vitest-environment node

import { expect, layer, vi } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { currentUserOrNull, shareCurrentUserThen } from "./read.ts";
import type { CurrentUser } from "./read.ts";

const NOBODY = currentUserOrNull(Option.none());

const makeFakes = () => ({
  next: vi.fn<() => Promise<void>>().mockResolvedValue(),
  share: vi.fn<(currentUser: CurrentUser) => void>(),
});

// Outside a request Void's auth middleware has stored no session, which is
// what a signed-out request reads.
layer(Layer.empty)("shareCurrentUserThen outside a signed-in request", (it) => {
  it.effect(
    "should share nobody and then run the rest of the request when a page is requested",
    () =>
      Effect.gen(function* () {
        const { next, share } = makeFakes();

        yield* Effect.promise(() =>
          shareCurrentUserThen("/profile", share, next)
        );

        expect({
          nextCalls: next.mock.calls.length,
          nextRanAfterShare:
            (next.mock.invocationCallOrder[0] ?? 0) >
            (share.mock.invocationCallOrder[0] ?? 0),
          shared: share.mock.calls,
        }).toStrictEqual({
          nextCalls: 1,
          nextRanAfterShare: true,
          shared: [[NOBODY]],
        });
      })
  );

  it.effect(
    "should run the rest of the request without reading anyone when an API route is requested",
    () =>
      Effect.gen(function* () {
        const { next, share } = makeFakes();

        yield* Effect.promise(() =>
          shareCurrentUserThen("/api/avatars", share, next)
        );

        expect({
          nextCalls: next.mock.calls.length,
          shareCalls: share.mock.calls.length,
        }).toStrictEqual({ nextCalls: 1, shareCalls: 0 });
      })
  );
});
