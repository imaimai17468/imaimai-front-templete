import { describe, expect, it } from "vite-plus/test";
import { splitInlineCode } from "./inline-code.ts";

describe(splitInlineCode, () => {
  it("should mark the run inside a backtick pair as code when prose surrounds it", () => {
    expect(splitInlineCode("edit `src/pages/` to add a page")).toStrictEqual([
      { kind: "text", start: 0, value: "edit " },
      { kind: "code", start: 6, value: "src/pages/" },
      { kind: "text", start: 17, value: " to add a page" },
    ]);
  });

  it("should answer one text run when the copy holds no backtick", () => {
    expect(splitInlineCode("Vitest と Testing Library")).toStrictEqual([
      { kind: "text", start: 0, value: "Vitest と Testing Library" },
    ]);
  });

  it("should drop the empty runs and keep each run's own start when pairs touch", () => {
    expect(splitInlineCode("`/login``/login`")).toStrictEqual([
      { kind: "code", start: 1, value: "/login" },
      { kind: "code", start: 9, value: "/login" },
    ]);
  });

  it("should keep an unpaired backtick and the copy after it as text when the backticks are odd", () => {
    expect(splitInlineCode("run `bun` then `dev to start")).toStrictEqual([
      { kind: "text", start: 0, value: "run " },
      { kind: "code", start: 5, value: "bun" },
      { kind: "text", start: 9, value: " then " },
      { kind: "text", start: 15, value: "`dev to start" },
    ]);
  });
});
