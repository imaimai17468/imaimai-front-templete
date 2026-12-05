import { Match, Predicate } from "effect";
import { describe, expect, it } from "vite-plus/test";
import type { HtmlEscapedString } from "void/html";
import {
  PREVIEW_IMAGE_RENDER_OPTIONS,
  previewImageCard,
} from "./preview-image-card.ts";
import { SITE_METADATA } from "./site-metadata.content.ts";

// The card interpolates no promise, so the template is already rendered, and a
// promise here leaves the parsed card empty. The Effect lint rules refuse an
// `await` in a test, which would otherwise settle the union.
const markupOf = Match.type<
  HtmlEscapedString | Promise<HtmlEscapedString>
>().pipe(
  Match.when(Predicate.isPromise, () => ""),
  Match.orElse(String)
);

describe(previewImageCard, () => {
  it("should show the site's name as the heading over its summary when the image is drawn", () => {
    const card = new DOMParser().parseFromString(
      markupOf(previewImageCard()),
      "text/html"
    );

    expect({
      heading: card.querySelector("main > h1")?.textContent.trim(),
      summary: card.querySelector("main > h1 + p")?.textContent.trim(),
    }).toStrictEqual({
      heading: SITE_METADATA.title,
      summary: SITE_METADATA.description,
    });
  });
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
