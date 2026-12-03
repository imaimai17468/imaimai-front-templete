import { describe, expect, it, vi } from "vite-plus/test";
import {
  importVisitorsOf,
  isTestStem,
  resolveImportTarget,
  srcPathOf,
  stripSourceExtension,
  toModuleStem,
} from "./file-paths.js";
import type { ImportFound } from "./file-paths.js";

describe(srcPathOf, () => {
  it("should return the path from src down when the file sits under src", () => {
    // Act
    const srcPath = srcPathOf({ filename: "/repo/src/pages/login/route.tsx" });

    // Assert
    expect(srcPath).toBe("src/pages/login/route.tsx");
  });

  it("should return null when the file sits outside src", () => {
    // Act
    const srcPath = srcPathOf({
      filename: "/repo/tools/oxlint-plugins/arch-rules.js",
    });

    // Assert
    expect(srcPath).toBeNull();
  });
});

describe(stripSourceExtension, () => {
  it.each([
    ["src/pages/login/route.tsx", "src/pages/login/route"],
    ["src/shared/lib/env.ts", "src/shared/lib/env"],
    ["src/shared/ui/button.jsx", "src/shared/ui/button"],
    ["tools/oxlint-plugins/arch-rules.js", "tools/oxlint-plugins/arch-rules"],
  ])("should strip the source extension when the path is %s", (path, stem) => {
    // Act
    const stripped = stripSourceExtension(path);

    // Assert
    expect(stripped).toBe(stem);
  });

  it("should leave a path unchanged when it does not end in a source extension", () => {
    // Act
    const stripped = stripSourceExtension("src/pages/api/messages.json");

    // Assert
    expect(stripped).toBe("src/pages/api/messages.json");
  });
});

describe(isTestStem, () => {
  it.each(["src/shared/lib/env.test", "src/shared/lib/env.spec"])(
    "should count the stem as a test when it is %s",
    (stem) => {
      // Act
      const isTest = isTestStem(stem);

      // Assert
      expect(isTest).toBeTruthy();
    }
  );

  it("should not count the stem as a test when its name continues past .test", () => {
    // Act
    const isTest = isTestStem("src/shared/lib/env.test-utils");

    // Assert
    expect(isTest).toBeFalsy();
  });
});

describe(toModuleStem, () => {
  it.each([
    ["user.ts", "user"],
    ["user.test.ts", "user"],
    ["header.spec.tsx", "header"],
    ["sign-in", "sign-in"],
  ])(
    "should strip the extension and test suffix when the name is %s",
    (name, stem) => {
      expect(toModuleStem(name)).toBe(stem);
    }
  );
});

describe(resolveImportTarget, () => {
  it.each([
    ["@/shared/lib/utils", "src/shared/lib/utils"],
    [
      "@/features/sign-in/../edit-profile/save",
      "src/features/edit-profile/save",
    ],
    ["./outcome.ts", "src/features/sign-in/outcome.ts"],
    ["../edit-profile/save", "src/features/edit-profile/save"],
    ["@/shared/lib/auth/session.entry", "src/shared/lib/auth/session"],
    ["./dev.entry", "src/features/sign-in/dev"],
  ])(
    "should resolve the path when the specifier is %s",
    (specifier, target) => {
      expect(
        resolveImportTarget("src/features/sign-in/sign-in.ts", specifier)
      ).toBe(target);
    }
  );

  it("should return null when the specifier names a package", () => {
    expect(
      resolveImportTarget("src/features/sign-in/sign-in.ts", "effect")
    ).toBeNull();
  });
});

describe(importVisitorsOf, () => {
  it.each([
    "ExportAllDeclaration",
    "ExportNamedDeclaration",
    "ImportDeclaration",
    "ImportExpression",
  ] as const)(
    "should hand the specifier to the check when a %s carries one",
    (visitor) => {
      // Arrange
      const check = vi.fn<(found: ImportFound) => void>();
      const node = { source: { value: "@/shared/lib/utils" } };

      // Act
      importVisitorsOf(check)[visitor](node);

      // Assert
      expect(check).toHaveBeenCalledWith({
        isTypeOnly: false,
        node,
        specifier: "@/shared/lib/utils",
      });
    }
  );

  it.each([
    ["an import", { importKind: "type" }],
    ["a re-export", { exportKind: "type" }],
  ])(
    "should mark it type-only when %s brings in types alone",
    (_label, kind) => {
      // Arrange
      const check = vi.fn<(found: ImportFound) => void>();

      // Act
      importVisitorsOf(check).ImportDeclaration({
        ...kind,
        source: { value: "@/shared/lib/utils" },
      });

      // Assert
      expect(check).toHaveBeenCalledWith(
        expect.objectContaining({ isTypeOnly: true })
      );
    }
  );

  it.each([
    ["no source", { source: null }],
    ["a source that is not a string", { source: { value: 1 } }],
  ])("should skip the node when it has %s", (_label, node) => {
    // Arrange
    const check = vi.fn<(found: ImportFound) => void>();

    // Act
    importVisitorsOf(check).ExportNamedDeclaration(node);

    // Assert
    expect(check).not.toHaveBeenCalled();
  });
});
