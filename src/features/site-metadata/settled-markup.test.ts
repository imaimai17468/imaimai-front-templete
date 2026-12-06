import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { html } from "void/html";
import { settledMarkup } from "./settled-markup.ts";

describe(settledMarkup, () => {
  it.effect(
    "should hand back the markup as a plain string when the template interpolated no promise",
    () =>
      Effect.gen(function* () {
        const markup = yield* settledMarkup(html`<p>${"a & b"}</p>`);

        expect(markup).toBe("<p>a &amp; b</p>");
      })
  );

  it.effect(
    "should wait for the markup when the template interpolated a promise",
    () =>
      Effect.gen(function* () {
        const later = vi.fn<() => Promise<string>>().mockResolvedValue("later");

        const markup = yield* settledMarkup(html`<p>${later()}</p>`);

        expect(markup).toBe("<p>later</p>");
      })
  );
});
