// @vitest-environment node

import { describe, expect, it, vi } from "@effect/vitest";
import { Cause, Effect, Layer, Option } from "effect";
import { DriverFailed } from "@/shared/testing/defect";
import { capturedReports } from "@/shared/testing/error-reports";
import {
  EdgeCache,
  edgeCachedResponse,
  edgeCacheKey,
  serveEdgeCached,
} from "./edge-cache.server.ts";
import type { EdgeCachedRoute, NamedCaches } from "./edge-cache.server.ts";

const OG_URL = "https://example.com/og";
const OG_KEY = `${OG_URL}?edge-cache-version=v1`;
const CACHED_BODY = "cached image";
const RENDERED_BODY = "rendered image";

const cacheUnavailable = new Cause.UnknownError(
  DriverFailed.make({ message: "cache unavailable" })
);

interface StoredEntry {
  readonly body: string;
  readonly key: string;
}

/**
 * A cache that answers every read with `read` and every write with `write`,
 * recording the keys it was asked for and the bodies it was handed.
 */
const recordingCache = (
  read: Effect.Effect<Option.Option<Response>, Cause.UnknownError>,
  write: Effect.Effect<void, Cause.UnknownError>
) => {
  const matched: string[] = [];
  const stored: StoredEntry[] = [];

  const layer = Layer.succeed(
    EdgeCache,
    EdgeCache.of({
      match: (key) =>
        Effect.sync(() => matched.push(key.url)).pipe(Effect.andThen(read)),
      put: (key, response) =>
        Effect.promise(() => response.text()).pipe(
          Effect.tap((body) =>
            Effect.sync(() => stored.push({ body, key: key.url }))
          ),
          Effect.andThen(write)
        ),
    })
  );

  return { layer, matched, stored };
};

const holding = Effect.sync(() => Option.some(new Response(CACHED_BODY)));
const missing = Effect.succeed(Option.none<Response>());

/** A route that counts its renders and keeps what it was asked to wait for. */
const recordingRoute = () => {
  const pending: Promise<void>[] = [];
  const renders: string[] = [];

  const route: EdgeCachedRoute = {
    render: () => {
      renders.push(RENDERED_BODY);

      return new Response(RENDERED_BODY);
    },
    version: Effect.succeed("v1"),
    waitUntil: (write) => {
      pending.push(write);
    },
  };

  return { pending, renders, route };
};

const bodyOf = (response: Response) => Effect.promise(() => response.text());

const settled = (pending: readonly Promise<void>[]) =>
  Effect.all(pending.map((write) => Effect.promise(() => write)));

const answerThrough = (
  layer: Layer.Layer<EdgeCache>,
  request: Request,
  route: EdgeCachedRoute
) => edgeCachedResponse(request, route).pipe(Effect.provide(layer));

describe(edgeCacheKey, () => {
  it("should key the request by its origin, its path and the version alone when the request carries a query and a fragment", () => {
    expect(edgeCacheKey(`${OG_URL}?fresh=1#top`, "v1").url).toBe(OG_KEY);
  });

  it("should key two versions apart when the version changes", () => {
    expect(edgeCacheKey(OG_URL, "v2").url).not.toBe(OG_KEY);
  });
});

describe(edgeCachedResponse, () => {
  it.effect(
    "should answer with the cached response without rendering when the cache holds one",
    () =>
      Effect.gen(function* () {
        const cache = recordingCache(holding, Effect.void);
        const { pending, renders, route } = recordingRoute();

        const response = yield* answerThrough(
          cache.layer,
          new Request(OG_URL),
          route
        );

        expect({
          body: yield* bodyOf(response),
          matched: cache.matched,
          pending: pending.length,
          renders,
        }).toStrictEqual({
          body: CACHED_BODY,
          matched: [OG_KEY],
          pending: 0,
          renders: [],
        });
      })
  );

  it.effect(
    "should render once, answer with the render and store a copy under the versioned key when the cache holds nothing",
    () =>
      Effect.gen(function* () {
        const cache = recordingCache(missing, Effect.void);
        const { pending, renders, route } = recordingRoute();

        const response = yield* answerThrough(
          cache.layer,
          new Request(OG_URL),
          route
        );

        const body = yield* bodyOf(response);
        yield* settled(pending);

        expect({ body, renders, stored: cache.stored }).toStrictEqual({
          body: RENDERED_BODY,
          renders: [RENDERED_BODY],
          stored: [{ body: RENDERED_BODY, key: OG_KEY }],
        });
      })
  );

  it.effect(
    "should render, store the render and report the read when the cache fails to answer",
    () =>
      Effect.gen(function* () {
        const cache = recordingCache(
          Effect.fail(cacheUnavailable),
          Effect.void
        );

        const { pending, route } = recordingRoute();

        const response = yield* answerThrough(
          cache.layer,
          new Request(OG_URL),
          route
        );

        const body = yield* bodyOf(response);
        yield* settled(pending);

        expect({
          body,
          reported: yield* capturedReports,
          stored: cache.stored,
        }).toStrictEqual({
          body: RENDERED_BODY,
          reported: [
            {
              event: "edgeCache.readFailed",
              message: "cache unavailable",
              name: "DriverFailed",
              operations: ["edgeCachedResponse"],
            },
          ],
          stored: [{ body: RENDERED_BODY, key: OG_KEY }],
        });
      })
  );

  it.effect(
    "should still answer with the render and report the write when the cache fails to store it",
    () =>
      Effect.gen(function* () {
        const cache = recordingCache(missing, Effect.fail(cacheUnavailable));
        const { pending, route } = recordingRoute();

        const response = yield* answerThrough(
          cache.layer,
          new Request(OG_URL),
          route
        );

        const body = yield* bodyOf(response);
        yield* settled(pending);

        expect({ body, reported: yield* capturedReports }).toStrictEqual({
          body: RENDERED_BODY,
          reported: [
            {
              event: "edgeCache.writeFailed",
              message: "cache unavailable",
              name: "DriverFailed",
              operations: ["edgeCachedResponse"],
            },
          ],
        });
      })
  );

  it.effect(
    "should render without reading or writing the cache when the request is a HEAD",
    () =>
      Effect.gen(function* () {
        const cache = recordingCache(holding, Effect.void);
        const { pending, route } = recordingRoute();

        const response = yield* answerThrough(
          cache.layer,
          new Request(OG_URL, { method: "HEAD" }),
          route
        );

        expect({
          body: yield* bodyOf(response),
          matched: cache.matched,
          pending: pending.length,
        }).toStrictEqual({ body: RENDERED_BODY, matched: [], pending: 0 });
      })
  );
});

/** Named caches whose one cache answers every read with `stored`. */
const fakeCaches = (stored: Option.Option<Response>) => {
  const match = vi
    .fn<Cache["match"]>()
    .mockResolvedValue(Option.getOrUndefined(stored));

  const put = vi.fn<Cache["put"]>().mockResolvedValue();
  const open = vi.fn<NamedCaches["open"]>().mockResolvedValue({ match, put });

  return { layer: EdgeCache.layerFrom(() => ({ open })), match, open, put };
};

describe("EdgeCache.layerFrom", () => {
  it.effect(
    "should read and write the cache opened by the name earlier deploys stored under when the runtime has caches",
    () => {
      const held = new Response(CACHED_BODY);
      const caches = fakeCaches(Option.some(held));

      return Effect.gen(function* () {
        const cache = yield* EdgeCache;
        const key = new Request(OG_KEY);
        const rendered = new Response(RENDERED_BODY);

        const found = yield* cache.match(key);
        yield* cache.put(key, rendered);

        expect({
          found,
          matched: caches.match.mock.calls,
          opened: caches.open.mock.calls,
          put: caches.put.mock.calls,
        }).toStrictEqual({
          found: Option.some(held),
          matched: [[key]],
          opened: [["edge-cache"], ["edge-cache"]],
          put: [[key, rendered]],
        });
      }).pipe(Effect.provide(caches.layer));
    }
  );

  it.effect("should find nothing when the cache holds no response", () => {
    const caches = fakeCaches(Option.none());

    return Effect.gen(function* () {
      const cache = yield* EdgeCache;

      expect(yield* cache.match(new Request(OG_KEY))).toStrictEqual(
        Option.none()
      );
    }).pipe(Effect.provide(caches.layer));
  });

  it.effect(
    "should fail each call rather than throw when the runtime's caches cannot be opened",
    () => {
      const open = vi
        .fn<NamedCaches["open"]>()
        .mockRejectedValue(DriverFailed.make({ message: "cache unavailable" }));

      return Effect.gen(function* () {
        const cache = yield* EdgeCache;
        const key = new Request(OG_KEY);

        const read = yield* Effect.flip(cache.match(key));
        const write = yield* Effect.flip(cache.put(key, new Response("")));

        expect({
          read: Cause.isUnknownError(read),
          write: Cause.isUnknownError(write),
        }).toStrictEqual({ read: true, write: true });
      }).pipe(Effect.provide(EdgeCache.layerFrom(() => ({ open }))));
    }
  );
});

describe("EdgeCache.layer", () => {
  it.effect(
    "should open the runtime's own caches when the runtime has a caches global",
    () => {
      const caches = fakeCaches(Option.none());

      return Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => vi.stubGlobal("caches", { open: caches.open })),
          () => Effect.sync(() => vi.unstubAllGlobals())
        );
        const cache = yield* EdgeCache;

        yield* cache.match(new Request(OG_KEY));

        expect(caches.open.mock.calls).toStrictEqual([["edge-cache"]]);
      }).pipe(Effect.provide(EdgeCache.layer));
    }
  );
});

describe(serveEdgeCached, () => {
  it.effect(
    "should render without reaching the runtime's cache when the request is a HEAD",
    () =>
      Effect.gen(function* () {
        const { renders, route } = recordingRoute();

        const response = yield* Effect.promise(() =>
          serveEdgeCached(new Request(OG_URL, { method: "HEAD" }), route)
        );

        expect({
          body: yield* bodyOf(response),
          renders,
        }).toStrictEqual({ body: RENDERED_BODY, renders: [RENDERED_BODY] });
      })
  );
});
