import { Option, Record, String, pipe } from "effect";

/**
 * The security headers every rendered HTML document carries.
 *
 * The document is where these matter: it is the response a third-party page
 * can frame, the one that carries the signed-in user's name and address in its
 * markup and in the page data it embeds, and the one a shared cache is most
 * likely to consider storable. The framework sets none of them.
 *
 * A redirect and `/api/avatars` answer with no HTML, so the guard's redirect
 * to /login carries none of them, and the avatar keeps its stricter
 * `Content-Security-Policy`.
 *
 * `Strict-Transport-Security` is deliberately absent: it belongs to every
 * response rather than to the rendered ones, which is the zone's setting and
 * not this record's, and a year-long pin from a dev build would outlive
 * whoever next serves that host over plain http.
 */
export const DOCUMENT_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
} satisfies Record<string, string>;

const isDocument = (response: Response): boolean =>
  Option.fromNullishOr(response.headers.get("Content-Type")).pipe(
    Option.exists(String.startsWith("text/html"))
  );

/**
 * Sets each of `DOCUMENT_HEADERS` through `setHeader`, in place of any value
 * the response already gave that name, when `response` is an HTML document,
 * and answers the headers it set: all of them, or none for any other response.
 */
export const applyDocumentHeaders = (
  response: Response,
  setHeader: (name: string, value: string) => void
): Readonly<Record<string, string>> => {
  if (!isDocument(response)) {
    return Record.empty();
  }

  return pipe(
    DOCUMENT_HEADERS,
    Record.map((value, name) => {
      setHeader(name, value);

      return value;
    })
  );
};
