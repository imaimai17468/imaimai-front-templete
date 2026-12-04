import { describe, expect, it, vi } from "vite-plus/test";
import rule, { describeSharedViolation } from "./shared-boundaries.js";

const makeContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

const importNode = (specifier: string) => ({ source: { value: specifier } });

describe(describeSharedViolation, () => {
  it.each([
    ["src/shared/gateway/user/read.ts", "src/shared/lib/auth/session/caller"],
    ["src/pages/login/_components/login-page.tsx", "src/shared/ui/alert"],
    ["src/pages/_components/root-layout.tsx", "src/pages/_components/header"],
    ["src/middleware/02.current-user.ts", "src/shared/gateway/user/read"],
    ["src/shared/testing/local-bindings.ts", "src/env"],
    ["src/auth.ts", "src/shared/lib/auth/options"],
    ["tools/lint.js", "src/pages/login/index"],
    ["src/shared/lib/utils.ts", "tools/pages/fixture"],
    ["src/shared/lib/utils.ts", "src/shared/pages/fixture"],
    ["src/shared/lib/utils.ts", "src/shared/src/pages/fixture"],
  ])("should return null when %s imports %s", (importerPath, targetPath) => {
    expect(describeSharedViolation(importerPath, targetPath)).toBeNull();
  });

  it.each([
    [
      "src/shared/lib/document-headers.ts",
      "src/middleware/01.document-headers",
      "middleware",
    ],
    [
      "src/shared/components/user-avatar/user-avatar.tsx",
      "src/pages/_components/header/header",
      "pages",
    ],
    [
      "src/shared/gateway/user/avatar/read.ts",
      "src/routes/api/avatars",
      "routes",
    ],
    ["src/shared/lib/utils.ts", "src/pages", "pages"],
    ["src/shared/lib/utils.ts", "src/routes", "routes"],
  ])(
    "should name the directory when %s imports %s",
    (importerPath, targetPath, top) => {
      expect(describeSharedViolation(importerPath, targetPath)).toBe(
        `\`src/shared/\` imports \`src/${top}/\`. What \`src/shared/\` holds is used from two or more places and reads none of them, so move what both need into \`src/shared/\`.`
      );
    }
  );
});

describe("shared-boundaries", () => {
  it("should report the import node when a shared module imports a page by alias", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/lib/utils.ts");
    const node = importNode("@/pages/login/_components/login-page");

    // Act
    rule.create(context).ImportDeclaration?.(node);

    // Assert
    expect(context.report).toHaveBeenCalledWith({
      message: expect.stringContaining("`src/shared/` imports `src/pages/`"),
      node,
    });
  });

  it("should report when a shared module reaches a page through a relative path", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/lib/utils.ts");

    // Act
    rule
      .create(context)
      .ExportAllDeclaration?.(
        importNode("../../pages/_components/header/header.tsx")
      );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each([
    ["a package", "effect"],
    ["another shared module", "@/shared/lib/utils"],
  ])("should not report when the file imports %s", (_label, specifier) => {
    // Arrange
    const context = makeContext("/repo/src/shared/gateway/user/read.ts");

    // Act
    rule.create(context).ImportDeclaration?.(importNode(specifier));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should visit nothing when the file sits outside src", () => {
    expect(rule.create(makeContext("/repo/tools/lint.js"))).toStrictEqual({});
  });
});
