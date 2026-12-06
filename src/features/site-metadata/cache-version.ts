import { Hash } from "effect";

/**
 * A value that hashes by what it holds. A function or a class instance would
 * hash by its identity, which differs in every isolate.
 */
type CacheVersionPart =
  | boolean
  | number
  | string
  | readonly CacheVersionPart[]
  | { readonly [field: string]: CacheVersionPart };

/**
 * A short name for `parts` that changes whenever one of them does, so a cache
 * key built from it misses once what the cached response was made from has
 * changed, and that every isolate computes alike.
 */
export const cacheVersionOf = (parts: readonly CacheVersionPart[]): string =>
  String(Hash.hash(parts));
