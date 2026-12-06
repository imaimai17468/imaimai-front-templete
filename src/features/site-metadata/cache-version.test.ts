import { describe, expect, it } from "vite-plus/test";
import { cacheVersionOf } from "./cache-version.ts";

describe(cacheVersionOf, () => {
  it("should name the parts alike when every part holds the same value", () => {
    expect(cacheVersionOf(["<main/>", { width: 1200 }])).toBe(
      cacheVersionOf(["<main/>", { width: 1200 }])
    );
  });

  it.each([
    ["a string part changes", ["<main>", { width: 1200 }]],
    ["an object part's field changes", ["<main/>", { width: 1201 }]],
    ["a part is added", ["<main/>", { width: 1200 }, "ja"]],
  ])("should name the parts differently when %s", (_label, changed) => {
    expect(cacheVersionOf(changed)).not.toBe(
      cacheVersionOf(["<main/>", { width: 1200 }])
    );
  });
});
