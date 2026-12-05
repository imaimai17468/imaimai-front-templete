import type { HeadConfig } from "void";
import { PREVIEW_IMAGE } from "./preview-image.ts";
import { SITE_METADATA } from "./site-metadata.content.ts";

// Void reads a value opening with two slashes as another host's address and
// leaves it as written, where a single slash resolves against the request. A
// request's path opens with a slash, so the first run of them is the leading
// one.
const LEADING_SLASHES = /[/\\]+/u;

/**
 * The head every page starts from at `path`: the site's title and summary,
 * and the Open Graph and X card tags that point a shared link at the preview
 * image. The URLs stay paths on this site, which Void makes absolute against
 * the request's origin, so the tags name whichever host served the page.
 */
export const siteHead = (path: string): HeadConfig => ({
  meta: [
    { content: SITE_METADATA.description, name: "description" },
    { content: "website", property: "og:type" },
    { content: SITE_METADATA.title, property: "og:title" },
    { content: SITE_METADATA.description, property: "og:description" },
    { content: path.replace(LEADING_SLASHES, "/"), property: "og:url" },
    { content: PREVIEW_IMAGE.path, property: "og:image" },
    { content: String(PREVIEW_IMAGE.width), property: "og:image:width" },
    { content: String(PREVIEW_IMAGE.height), property: "og:image:height" },
    {
      content: `${SITE_METADATA.title}: ${SITE_METADATA.description}`,
      property: "og:image:alt",
    },
    { content: "summary_large_image", name: "twitter:card" },
  ],
  title: SITE_METADATA.title,
});
