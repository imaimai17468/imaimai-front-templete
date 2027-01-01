// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { render } from "@/shared/testing/render";
import { InlineSegment } from "./inline-segment.tsx";

const rendered = (kind: "code" | "text") => {
  const { container } = render(
    <InlineSegment segment={{ kind, start: 0, value: "src/pages/" }} />
  );

  return {
    codeCount: container.querySelectorAll("code.font-mono").length,
    text: container.textContent,
  };
};

describe(InlineSegment, () => {
  it("should set the run in a monospace code element when it is code", () => {
    expect(rendered("code")).toStrictEqual({
      codeCount: 1,
      text: "src/pages/",
    });
  });

  it("should leave the run as plain text when it is prose", () => {
    expect(rendered("text")).toStrictEqual({
      codeCount: 0,
      text: "src/pages/",
    });
  });
});
