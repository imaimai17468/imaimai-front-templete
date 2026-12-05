import type { RoutePath } from "void/routes";

interface PreviewImage {
  readonly height: number;
  readonly path: RoutePath;
  readonly width: number;
}

/**
 * Where the site's social preview image is served and the size it is drawn
 * at, which the head advertises beside the image's URL. 1200 × 630 is the
 * landscape size `summary_large_image` cards and Open Graph previews crop to.
 */
export const PREVIEW_IMAGE = {
  height: 630,
  path: "/og",
  width: 1200,
} satisfies PreviewImage;
