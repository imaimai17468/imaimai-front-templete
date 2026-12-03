import { describe, expect, it, vi } from "vite-plus/test";
import rule, {
  describeSliceViolation,
  locateInLayers,
} from "./slice-boundaries.js";

const makeContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

const importNode = (specifier: string) => ({ source: { value: specifier } });

describe(locateInLayers, () => {
  it.each([
    [
      "src/entities/user/model/user.ts",
      { layer: "entities", rank: 1, slice: "user" },
    ],
    [
      "src/features/sign-in/sign-in.ts",
      { layer: "features", rank: 2, slice: "sign-in" },
    ],
    [
      "src/widgets/header/components/header.tsx",
      { layer: "widgets", rank: 3, slice: "header" },
    ],
    ["src/shared/lib/utils.ts", { layer: "shared", rank: 0, slice: null }],
    ["src/entities", { layer: "entities", rank: 1, slice: null }],
    [
      "src/entities/user.test.ts",
      { layer: "entities", rank: 1, slice: "user" },
    ],
    ["src/pages/login/index.tsx", { layer: "pages", rank: 4, slice: null }],
    ["src/routes/api/avatars.ts", { layer: "routes", rank: 4, slice: null }],
    [
      "src/middleware/02.current-user.ts",
      { layer: "middleware", rank: 4, slice: null },
    ],
  ])(
    "should return the layer and slice when the path is %s",
    (srcPath, place) => {
      expect(locateInLayers(srcPath)).toStrictEqual(place);
    }
  );

  it.each([
    "src/env.ts",
    "src/db/migrations/0001.sql",
    "tools/entities/user.ts",
  ])("should return null when %s sits outside the layers", (srcPath) => {
    expect(locateInLayers(srcPath)).toBeNull();
  });
});

describe(describeSliceViolation, () => {
  it.each([
    ["src/entities/user/gateway/read.ts", "src/shared/lib/utils"],
    [
      "src/widgets/header/components/header.tsx",
      "src/features/sign-in/sign-in",
    ],
    ["src/features/sign-in/sign-in.ts", "src/entities/user/model/user"],
    ["src/entities/user/gateway/read.ts", "src/entities/user/model/user"],
    ["src/entities/user.test.ts", "src/entities/user"],
    ["src/shared/gateway/runtime.ts", "src/shared/lib/service-keys"],
    ["src/pages/login/index.tsx", "src/widgets/header/components/header"],
    ["src/pages/login/index.tsx", "src/routes/api/avatars"],
    ["src/shared/testing/local-bindings.ts", "src/env"],
    ["src/auth.ts", "src/shared/lib/auth/options"],
  ])("should return null when %s imports %s", (importerPath, targetPath) => {
    expect(describeSliceViolation(importerPath, targetPath)).toBeNull();
  });

  it("should point at shared itself when shared imports a layer above it", () => {
    expect(
      describeSliceViolation(
        "src/shared/lib/utils.ts",
        "src/entities/user/model/user"
      )
    ).toBe(
      "`shared/` imports `entities/user/`, a layer above it. A layer imports only from the layers below it, so move what both need into `shared`."
    );
  });

  it.each([
    [
      "src/entities/user/gateway/read.ts",
      "src/pages/login/index",
      "`entities/user/` imports `pages/`, a layer above it. A layer imports only from the layers below it, so move what both need down to `entities` or lower.",
    ],
    [
      "src/shared/lib/document-headers.ts",
      "src/middleware/01.document-headers",
      "`shared/` imports `middleware/`, a layer above it. A layer imports only from the layers below it, so move what both need into `shared`.",
    ],
    [
      "src/features/sign-in/sign-in.ts",
      "src/routes/api/avatars",
      "`features/sign-in/` imports `routes/`, a layer above it. A layer imports only from the layers below it, so move what both need down to `features` or lower.",
    ],
  ])(
    "should name the layer to move down to when %s imports %s above it",
    (importerPath, targetPath, message) => {
      expect(describeSliceViolation(importerPath, targetPath)).toBe(message);
    }
  );

  it("should name both slices when a slice imports another slice of its layer", () => {
    expect(
      describeSliceViolation(
        "src/features/sign-in/sign-in.ts",
        "src/features/edit-profile/save"
      )
    ).toBe(
      "`features/sign-in/` imports `features/edit-profile/`, another slice of the same layer. Slices on one layer do not import each other, so move what both need to a lower layer."
    );
  });

  it("should ask for the slice when a slice imports its bare layer directory", () => {
    expect(
      describeSliceViolation("src/entities/user/model/user.ts", "src/entities")
    ).toBe(
      "`entities/user/` imports the `entities/` layer as a whole. Import the slice it needs, or move what both need to a lower layer."
    );
  });
});

describe("slice-boundaries", () => {
  it("should report the import node when an entity imports a feature by alias", () => {
    // Arrange
    const context = makeContext("/repo/src/entities/user/gateway/read.ts");
    const node = importNode("@/features/sign-in/sign-in");

    // Act
    rule.create(context).ImportDeclaration?.(node);

    // Assert
    expect(context.report).toHaveBeenCalledWith({
      message: expect.stringContaining(
        "`entities/user/` imports `features/sign-in/`"
      ),
      node,
    });
  });

  it.each([
    ["a relative path", "../edit-profile/save.ts"],
    [
      "an alias that steps out with ..",
      "@/features/sign-in/../edit-profile/save",
    ],
  ])(
    "should report when a slice reaches another slice through %s",
    (_label, specifier) => {
      // Arrange
      const context = makeContext("/repo/src/features/sign-in/sign-in.ts");

      // Act
      rule.create(context).ExportAllDeclaration?.(importNode(specifier));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it.each([
    ["a package", "effect"],
    ["a module below it", "@/shared/lib/utils"],
  ])("should not report when the file imports %s", (_label, specifier) => {
    // Arrange
    const context = makeContext("/repo/src/entities/user/gateway/read.ts");

    // Act
    rule.create(context).ImportDeclaration?.(importNode(specifier));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should visit nothing when the file sits outside src", () => {
    expect(rule.create(makeContext("/repo/tools/lint.js"))).toStrictEqual({});
  });
});
