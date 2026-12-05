import { describe, expect, it, vi } from "vite-plus/test";
import rule, { describeRouteRootImport } from "./no-route-root-imports.js";

const makeContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

const importNode = (specifier: string) => ({ source: { value: specifier } });

describe(describeRouteRootImport, () => {
  it.each([
    ["src/data/user/read.ts", "src/shared/infrastructure/auth/session/caller"],
    ["src/pages/login/index.tsx", "src/features/login/login-page"],
    ["src/pages/_components/root-layout.tsx", "src/pages/_components/header"],
    ["src/middleware/02.current-user.ts", "src/data/user/read"],
    ["src/routes/api/avatars.ts", "src/pages/_components/header"],
    ["src/shared/testing/local-bindings.ts", "src/env"],
    ["src/auth.ts", "src/shared/infrastructure/auth/options"],
    ["src/shared/lib/utils.ts", "tools/pages/fixture"],
    ["src/shared/lib/utils.ts", "src/shared/src/pages/fixture"],
  ])("should return null when %s imports %s", (importerPath, targetPath) => {
    expect(describeRouteRootImport(importerPath, targetPath)).toBeNull();
  });

  it.each([
    [
      "src/shared/lib/document-headers.ts",
      "src/middleware/01.document-headers",
      "src/middleware",
    ],
    ["src/data/user/avatar/read.ts", "src/routes/api/avatars", "src/routes"],
    ["src/domain/user.ts", "src/pages/profile/index.server", "src/pages"],
    ["src/auth.ts", "src/pages", "src/pages"],
  ])(
    "should name both sides when %s imports %s",
    (importerPath, targetPath, root) => {
      expect(describeRouteRootImport(importerPath, targetPath)).toBe(
        `\`${importerPath}\` imports \`${root}/\`. Only \`src/pages/\`, \`src/routes/\` and \`src/middleware/\` read each other, so move what both need out of \`${root}/\`.`
      );
    }
  );
});

describe("no-route-root-imports", () => {
  it("should report the import node when a gateway imports a page by alias", () => {
    // Arrange
    const context = makeContext("/repo/src/data/user/read.ts");
    const node = importNode("@/pages/login/index");

    // Act
    rule.create(context).ImportDeclaration?.(node);

    // Assert
    expect(context.report).toHaveBeenCalledWith({
      message: expect.stringContaining("imports `src/pages/`"),
      node,
    });
  });

  it("should report when a shared module reaches a page through a relative path", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/lib/utils.ts");

    // Act
    rule
      .create(context)
      .ExportAllDeclaration?.(importNode("../../pages/_components/header.tsx"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each([
    ["a package", "effect"],
    ["another module outside the route roots", "@/shared/lib/utils"],
  ])("should not report when the file imports %s", (_label, specifier) => {
    // Arrange
    const context = makeContext("/repo/src/data/user/read.ts");

    // Act
    rule.create(context).ImportDeclaration?.(importNode(specifier));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it.each([
    ["outside src", "/repo/tools/lint.js"],
    ["inside a route root", "/repo/src/pages/profile/index.server.ts"],
  ])("should visit nothing when the file sits %s", (_label, filename) => {
    expect(rule.create(makeContext(filename))).toStrictEqual({});
  });
});
