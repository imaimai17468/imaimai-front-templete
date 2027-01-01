// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { render } from "@/shared/testing/render";
import { SpecList } from "./spec-list.tsx";

const rowsOf = (count: number) =>
  Array.from({ length: count }, (_unused, index) => ({
    detail: `detail ${index}`,
    term: `term ${index}`,
  }));

const rendered = (count: number) => {
  const { container } = render(<SpecList rows={rowsOf(count)} />);
  const folded = container.querySelector("details");

  return {
    foldedTerms: folded?.querySelectorAll("dt").length ?? 0,
    shownTerms: container.querySelectorAll(":scope dl:not(details dl) dt")
      .length,
    summary: folded?.querySelector("summary span")?.textContent ?? null,
  };
};

describe(SpecList, () => {
  it("should show every row with nothing to open when the list fits the summary", () => {
    expect(rendered(4)).toStrictEqual({
      foldedTerms: 0,
      shownTerms: 4,
      summary: null,
    });
  });

  it("should fold the rows past the fourth and count them when the list is longer", () => {
    expect(rendered(6)).toStrictEqual({
      foldedTerms: 2,
      shownTerms: 4,
      summary: "もっと見る（残り 2 件）",
    });
  });
});
