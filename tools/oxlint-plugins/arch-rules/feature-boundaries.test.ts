import { describe, expect, it, vi } from "vite-plus/test";
import rule, { describeFeatureImport } from "./feature-boundaries.js";

const makeContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

const importNode = (specifier: string) => ({ source: { value: specifier } });

describe(describeFeatureImport, () => {
  it.each([
    [
      "src/features/profile/profile-page.tsx",
      "src/features/profile/field-error.tsx",
    ],
    ["src/features/profile/profile-form.tsx", "src/features/profile"],
    ["src/pages/profile/index.tsx", "src/features/profile/profile-page.tsx"],
    [
      "src/pages/profile/index.server.ts",
      "src/features/profile/save-profile.server",
    ],
    ["src/routes/api/avatars.ts", "src/features/profile/avatar-writer.server"],
    ["src/middleware/02.current-user.ts", "src/features/user-menu/user-menu"],
    ["src/data/user/read.ts", "src/domain/user"],
    ["src/features/profile/profile-page.tsx", "src/shared/ui/button"],
    ["src/features/profile/profile-page.tsx", "src/featuresx/profile/a"],
  ])("should return null when %s imports %s", (importerPath, targetPath) => {
    expect(describeFeatureImport(importerPath, targetPath)).toBeNull();
  });

  it("should name both features when one feature imports another", () => {
    expect(
      describeFeatureImport(
        "src/features/profile/profile-page.tsx",
        "src/features/user-menu/user-menu"
      )
    ).toBe(
      "The feature `profile` imports the feature `user-menu`. Features never read each other: compose them in `src/pages/`, or move what both need into `src/domain/`, `src/data/` or `src/shared/`."
    );
  });

  it.each([
    ["src/data/user/read.ts", "src/features/profile/update.server", "profile"],
    ["src/domain/user.ts", "src/features/login/outcome", "login"],
    ["src/shared/ui/page-title/page-title.tsx", "src/features/home", "home"],
  ])(
    "should name the importer and the feature when %s imports %s",
    (importerPath, targetPath, feature) => {
      expect(describeFeatureImport(importerPath, targetPath)).toBe(
        `\`${importerPath}\` imports the feature \`${feature}\`. A feature is read by its own modules and by \`src/pages/\`, \`src/routes/\` and \`src/middleware/\`, so move what both need into \`src/domain/\`, \`src/data/\` or \`src/shared/\`.`
      );
    }
  );
});

describe("feature-boundaries", () => {
  it("should report the import node when a feature reaches another through a relative path", () => {
    // Arrange
    const context = makeContext("/repo/src/features/profile/profile-page.tsx");
    const node = importNode("../login/login-page.tsx");

    // Act
    rule.create(context).ImportDeclaration?.(node);

    // Assert
    expect(context.report).toHaveBeenCalledWith({
      message: expect.stringContaining("imports the feature `login`"),
      node,
    });
  });

  it.each([
    ["a package", "effect"],
    ["a module of its own feature", "./field-error.tsx"],
  ])("should not report when the file imports %s", (_label, specifier) => {
    // Arrange
    const context = makeContext("/repo/src/features/profile/profile-page.tsx");

    // Act
    rule.create(context).ImportDeclaration?.(importNode(specifier));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should visit nothing when the file sits outside src", () => {
    expect(rule.create(makeContext("/repo/tools/lint.js"))).toStrictEqual({});
  });
});
