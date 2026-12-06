import { Effect, Match, Predicate } from "effect";
import type { HtmlEscapedString } from "void/html";

/**
 * The markup an `html` template produced as a plain string, waiting for it
 * where the template interpolated a promise. The template hands back a
 * `String` object, which `Hash.hash` would walk character by character.
 */
export const settledMarkup = (
  markup: HtmlEscapedString | Promise<HtmlEscapedString>
): Effect.Effect<string> =>
  Match.value(markup).pipe(
    Match.when(Predicate.isPromise, (pending) => Effect.promise(() => pending)),
    Match.orElse((rendered) => Effect.succeed(rendered)),
    Effect.map(String)
  );
