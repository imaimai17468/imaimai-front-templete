import { Record, pipe } from "effect";
import { describe, expect, it, vi } from "vite-plus/test";
import { EXPECTED_DOCUMENT_HEADERS } from "../../../scripts/smoke/smoke.expected.ts";
import { applyDocumentHeaders, DOCUMENT_HEADERS } from "./document-headers.ts";

describe("the document headers", () => {
  it("should hold every header and value a rendered document must carry when a page answers", () => {
    expect(DOCUMENT_HEADERS).toStrictEqual(EXPECTED_DOCUMENT_HEADERS);
  });

  it("should set every document header in place of the response's own when the response is an HTML document", () => {
    const response = new Response("<p></p>", {
      headers: {
        "Cache-Control": "public, max-age=60",
        "Content-Type": "text/html; charset=utf-8",
      },
    });

    const applied = applyDocumentHeaders(response, (name, value) => {
      response.headers.set(name, value);
    });

    expect({
      applied,
      carried: pipe(
        DOCUMENT_HEADERS,
        Record.map((_value, name) => response.headers.get(name))
      ),
    }).toStrictEqual({ applied: DOCUMENT_HEADERS, carried: DOCUMENT_HEADERS });
  });

  it("should set nothing when the response is not HTML", () => {
    const set = vi.fn<(name: string, value: string) => void>();

    const applied = applyDocumentHeaders(
      Response.json({ error: "Not found" }, { status: 404 }),
      set
    );

    expect({ applied, setCalls: set.mock.calls.length }).toStrictEqual({
      applied: {},
      setCalls: 0,
    });
  });
});
