// @vitest-environment jsdom
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cacheVersionOf } from "./cache-version.ts";
import {
  PREVIEW_IMAGE_CACHE_VERSION,
  PREVIEW_IMAGE_RENDER_OPTIONS,
  previewImageCard,
} from "./preview-image-card.ts";
import { settledMarkup } from "./settled-markup.ts";
import { SITE_METADATA } from "./site-metadata.content.ts";

describe(previewImageCard, () => {
  it.effect(
    "should show the site's name as the heading over its summary when the image is drawn",
    () =>
      Effect.gen(function* () {
        const card = new DOMParser().parseFromString(
          yield* settledMarkup(previewImageCard()),
          "text/html"
        );

        expect({
          heading: card.querySelector("main > h1")?.textContent.trim(),
          summary: card.querySelector("main > h1 + p")?.textContent.trim(),
        }).toStrictEqual({
          heading: SITE_METADATA.title,
          summary: SITE_METADATA.description,
        });
      })
  );
});

describe("the preview image's render options", () => {
  it("should draw at the size the head advertises in a family Browser Run holds Japanese glyphs in when the card renders", () => {
    expect(PREVIEW_IMAGE_RENDER_OPTIONS).toStrictEqual({
      font: ["Noto Sans CJK JP", "sans-serif"],
      height: 630,
      lang: "ja",
      width: 1200,
    });
  });
});

describe("the preview image's cache version", () => {
  it.effect(
    "should name the card by its markup and its render options when an edge cache keys the image",
    () =>
      Effect.gen(function* () {
        const markup = yield* settledMarkup(previewImageCard());

        expect(yield* PREVIEW_IMAGE_CACHE_VERSION).toBe(
          cacheVersionOf([markup, PREVIEW_IMAGE_RENDER_OPTIONS])
        );
      })
  );
});
