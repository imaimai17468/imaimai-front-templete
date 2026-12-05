import { describe, expect, it, vi } from "vite-plus/test";
import rule, {
  describeSharedDomainImport,
} from "./shared-imports-no-domain.js";

const makeContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

const importNode = (specifier: string) => ({ source: { value: specifier } });

describe(describeSharedDomainImport, () => {
  it.each([
    ["src/shared/lib/utils.ts", "src/shared/ui/button"],
    ["src/shared/lib/utils.ts", "src/env"],
    ["src/shared/lib/utils.ts", "src/entitiesx/user"],
    ["src/shared/lib/utils.ts", "src/shared/entities/user"],
    ["src/shared/lib/utils.ts", "src/shared/src/entities/user"],
  ])("should return null when %s imports %s", (importerPath, targetPath) => {
    expect(describeSharedDomainImport(importerPath, targetPath)).toBeNull();
  });

  it.each([
    [
      "src/shared/components/user-avatar/user-avatar.tsx",
      "src/entities/user/user",
      "entities",
    ],
    ["src/shared/testing/local-bindings.ts", "src/gateway/runtime", "gateway"],
    ["src/shared/lib/utils.ts", "src/entities", "entities"],
    ["src/shared/lib/utils.ts", "src/domain/user", "domain"],
    ["src/shared/infrastructure/runtime.ts", "src/data/user/read", "data"],
  ])(
    "should name the domain directory when %s imports %s",
    (importerPath, targetPath, root) => {
      expect(describeSharedDomainImport(importerPath, targetPath)).toBe(
        `\`${importerPath}\` imports \`src/${root}/\`. \`src/shared/\` holds what knows no domain, so move the module out of \`src/shared/\` into the directory that matches what it knows.`
      );
    }
  );
});

describe("shared-imports-no-domain", () => {
  it("should report the import node when a shared module imports an entity by alias", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/components/x.tsx");
    const node = importNode("@/entities/user/user");

    // Act
    rule.create(context).ImportDeclaration?.(node);

    // Assert
    expect(context.report).toHaveBeenCalledWith({
      message: expect.stringContaining("imports `src/entities/`"),
      node,
    });
  });

  it("should report when a shared module reaches a gateway through a relative path", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/lib/utils.ts");

    // Act
    rule
      .create(context)
      .ExportAllDeclaration?.(importNode("../../gateway/runtime.ts"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a shared module imports a package", () => {
    // Arrange
    const context = makeContext("/repo/src/shared/lib/utils.ts");

    // Act
    rule.create(context).ImportDeclaration?.(importNode("effect"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it.each([
    ["outside src", "/repo/tools/lint.js"],
    ["outside src/shared", "/repo/src/gateway/user/read.ts"],
  ])("should visit nothing when the file sits %s", (_label, filename) => {
    expect(rule.create(makeContext(filename))).toStrictEqual({});
  });
});
