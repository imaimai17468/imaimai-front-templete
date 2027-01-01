import { Context, Effect, Layer, Option } from "effect";
import type { Cause } from "effect";
import { reportError } from "@/shared/infrastructure/report-error";
import { makeRunHandler } from "@/shared/infrastructure/runtime";

const EDGE_CACHE_NAME = "edge-cache";

/**
 * The part of the Workers Cache API this module calls: a cache opened by name,
 * read and written by request.
 */
export interface NamedCaches {
  readonly open: (name: string) => Promise<Pick<Cache, "match" | "put">>;
}

/**
 * A Workers Cache API cache, which holds a response in the data center that
 * served it until the response's own `Cache-Control` lets it go.
 *
 * A service rather than direct calls to the `caches` global so a test provides
 * a cache without a Cloudflare environment.
 */
export class EdgeCache extends Context.Service<
  EdgeCache,
  {
    readonly match: (
      key: Request
    ) => Effect.Effect<Option.Option<Response>, Cause.UnknownError>;
    readonly put: (
      key: Request,
      response: Response
    ) => Effect.Effect<void, Cause.UnknownError>;
  }
>()("my-app/features/site-metadata/edge-cache.server/EdgeCache") {
  /**
   * The cache `storage` opens. `storage` is read on each call, inside the
   * call's failure handling, so a runtime with no `caches` global fails each
   * call rather than throwing.
   */
  static readonly layerFrom = (storage: () => NamedCaches) =>
    Layer.succeed(
      EdgeCache,
      EdgeCache.of({
        match: (key) =>
          Effect.tryPromise(() =>
            storage()
              .open(EDGE_CACHE_NAME)
              .then((cache) => cache.match(key))
          ).pipe(Effect.map((cached) => Option.fromUndefinedOr(cached))),
        put: (key, response) =>
          Effect.tryPromise(() =>
            storage()
              .open(EDGE_CACHE_NAME)
              .then((cache) => cache.put(key, response))
          ),
      })
    );

  static readonly layer = EdgeCache.layerFrom(() => caches);
}

const VERSION_PARAMETER = "edge-cache-version";

/**
 * The cache key for a request to `url`: its origin and path with `version` as
 * the only query parameter. The request's own query is dropped, so a caller
 * cannot reach a fresh render by appending one, and a new `version` misses
 * whatever an earlier one stored.
 */
export const edgeCacheKey = (url: string, version: string): Request => {
  const key = new URL(url);
  key.search = new URLSearchParams({ [VERSION_PARAMETER]: version }).toString();
  key.hash = "";

  return new Request(key);
};

/** How a cached route makes its response and keeps the request alive. */
export interface EdgeCachedRoute {
  /** Makes the response anew, for a miss and for any request but a GET. */
  readonly render: () => Response;
  /** Names what `render` makes, so a change to it misses the cache. */
  readonly version: Effect.Effect<string>;
  /** Keeps the request alive until the write to the cache settles. */
  readonly waitUntil: (pending: Promise<void>) => void;
}

const EDGE_CACHE_READ_FAILED = "edgeCache.readFailed";
const EDGE_CACHE_WRITE_FAILED = "edgeCache.writeFailed";

/**
 * The response for `request` from the data center's cache, or `render`'s
 * response when the cache holds none, with a copy stored in the background.
 *
 * Any request but a GET is answered by `render` without touching the cache,
 * because the Cache API stores only GET responses, and a HEAD answered by a
 * lazily drawn response must not read its body. A cache that fails to answer
 * counts as a miss, and a write that fails leaves the response untouched; both
 * are logged.
 */
export const edgeCachedResponse = Effect.fn("edgeCachedResponse")(function* (
  request: Request,
  route: EdgeCachedRoute
) {
  if (request.method !== "GET") {
    return route.render();
  }

  const cache = yield* EdgeCache;
  const key = edgeCacheKey(request.url, yield* route.version);

  const cached = yield* cache
    .match(key)
    .pipe(
      Effect.catchTag("UnknownError", (failure) =>
        reportError(EDGE_CACHE_READ_FAILED, failure.cause).pipe(
          Effect.as(Option.none<Response>())
        )
      )
    );

  if (Option.isSome(cached)) {
    return cached.value;
  }

  const response = route.render();
  const context = yield* Effect.context();
  route.waitUntil(
    Effect.runPromiseWith(context)(
      cache
        .put(key, response.clone())
        .pipe(
          Effect.catchTag("UnknownError", (failure) =>
            reportError(EDGE_CACHE_WRITE_FAILED, failure.cause)
          )
        )
    )
  );

  return response;
});

const runEdgeCacheHandler = makeRunHandler(EdgeCache.layer);

/** Answers `request` through the data center's cache as `route` describes. */
export const serveEdgeCached = (
  request: Request,
  route: EdgeCachedRoute
): Promise<Response> => runEdgeCacheHandler(edgeCachedResponse(request, route));
