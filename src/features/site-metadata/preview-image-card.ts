import { Effect } from "effect";
import { html, raw } from "void/html";
import type { OgImageResponseOptions } from "void/image";
import { cacheVersionOf } from "./cache-version.ts";
import { PREVIEW_IMAGE } from "./preview-image.ts";
import { settledMarkup } from "./settled-markup.ts";
import { SITE_METADATA } from "./site-metadata.content.ts";
import appStyles from "@/styles.css?inline";

/**
 * The social preview image's markup: the site's name over its summary, drawn
 * with the app's own stylesheet so the image takes the light theme's tokens
 * and the classes the pages use.
 */
export const previewImageCard = () =>
  html`<style>
      ${raw(appStyles)}
    </style>
    <main class="flex h-full flex-col justify-end gap-8 p-20">
      <h1 class="text-7xl font-semibold tracking-tight">
        ${SITE_METADATA.title}
      </h1>
      <p class="text-4xl leading-relaxed text-muted-foreground">
        ${SITE_METADATA.description}
      </p>
    </main>`;

/**
 * How the card is drawn. Browser Run's default Roboto has no Japanese glyphs,
 * and Noto Sans CJK JP is the Japanese family Browser Run preinstalls.
 */
export const PREVIEW_IMAGE_RENDER_OPTIONS = {
  font: ["Noto Sans CJK JP", "sans-serif"],
  height: PREVIEW_IMAGE.height,
  lang: "ja",
  width: PREVIEW_IMAGE.width,
} satisfies OgImageResponseOptions;

/**
 * Names the card as it is drawn, from its markup (the stylesheet it embeds
 * included) and its render options, so a change to either misses an image an
 * edge cache stored for the card before.
 */
export const PREVIEW_IMAGE_CACHE_VERSION: Effect.Effect<string> = settledMarkup(
  previewImageCard()
).pipe(
  Effect.map((markup) => cacheVersionOf([markup, PREVIEW_IMAGE_RENDER_OPTIONS]))
);
