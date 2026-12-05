import { describe, expect, it, vi } from "vite-plus/test";
import rule from "./layer-boundaries.js";

const makeLayerContext = (filename?: string) => ({
  filename,
  report: vi.fn<(descriptor: { message: string; node: unknown }) => void>(),
});

// A non-string source is what the rule's own guard rejects, so the fixture
// has to be able to produce one.
type ImportSource = string | number;

const importNode = (specifier: ImportSource, importedNames: string[] = []) => ({
  source: { value: specifier },
  specifiers: importedNames.map((name) => ({
    imported: { name, type: "Identifier" },
    type: "ImportSpecifier",
  })),
});

/** How many reports a file's single import draws. */
const reportCount = (filename: string, specifier: string, typeOnly = false) => {
  const context = makeLayerContext(filename);
  rule.create(context).ImportDeclaration?.({
    ...importNode(specifier),
    importKind: typeOnly ? "type" : "value",
  });
  return context.report.mock.calls.length;
};

/** The messages a file's single import draws. */
const messagesFor = (filename: string, specifier: string) => {
  const context = makeLayerContext(filename);
  rule.create(context).ImportDeclaration?.(importNode(specifier));
  return context.report.mock.calls.map(([{ message }]) => message);
};

describe("layer-boundaries", () => {
  it("should not report when a page's server file imports a gateway via alias", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/account/profile/index.server.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/entities/user/gateway/read.fn"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should report when a route imports a module inside the session directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/shared/lib/auth/session/caller")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each([
    "/repo/src/widgets/header/components/header.tsx",
    "/repo/src/pages/login/_components/sign-in-button.tsx",
    "/repo/src/shared/ui/button.tsx",
  ])(
    "should report when the component at %s imports the database client",
    (filename) => {
      // Arrange
      const context = makeLayerContext(filename);
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode("void/db"));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it("should report when a component imports Cloudflare Workers directly", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/widgets/header/components/header.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("cloudflare:workers"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a component imports an entity", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/account/profile/_components/profile-page.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/entities/user"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it.each(["@/shared/lib/auth/better-auth", "@/features/sign-in"])(
    "should allow the auth adapter %s when a route imports it",
    (specifier) => {
      // Arrange
      const context = makeLayerContext("/repo/src/pages/login/index.tsx");
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode(specifier));

      // Assert
      expect(context.report).not.toHaveBeenCalled();
    }
  );

  it.each([
    "@/shared/lib/auth/session",
    "void/storage",
    "cloudflare:workers",
    "void/auth",
  ])("should report when a route dynamically imports %s", (specifier) => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/api/avatars.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportExpression?.(importNode(specifier));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each([
    "/repo/src/entities/user/gateway/read.fn.ts",
    "/repo/src/pages/login/_gateway/read.ts",
  ])("should report when the gateway at %s imports a route", (filename) => {
    // Arrange
    const context = makeLayerContext(filename);
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/pages/login/route"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a gateway imports a component", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/ui/button"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a gateway imports the session adapter", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/lib/auth/session"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a gateway imports the storage client", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/avatar/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("void/storage"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a gateway imports an entity", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/entities/user"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a gateway imports a bare package specifier", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("effect"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a gateway imports a package whose subpath names a role directory", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/index.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@react-email/components"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it.each([
    "/repo/src/shared/entities/user/index.ts",
    "/repo/src/pages/login/_entities/plan.ts",
    "/repo/src/entities/user/model/user.ts",
  ])("should report when the entity at %s imports a gateway", (filename) => {
    // Arrange
    const context = makeLayerContext(filename);
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/entities/user/gateway"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when an entity imports the routes directory itself", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/entities/user/index.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/routes"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when an entity imports the lib directory itself", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/entities/user/index.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/lib"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when an entity imports an adapter", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/entities/user/index.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/lib/utils"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each(["void/storage", "void/env", "@auth-schema"])(
    "should report when an entity imports %s",
    (specifier) => {
      // Arrange
      const context = makeLayerContext(
        "/repo/src/shared/entities/user/index.ts"
      );
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode(specifier));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it("should report when an entity imports a component", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/entities/user/index.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/widgets/header/components"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a gateway imports a sibling gateway", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/entities/user/gateway/read.fn.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/gateway/runtime"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it.each([
    "@/pages/login/route",
    "@/entities/user/gateway",
    "@/shared/ui/button",
  ])("should report when an adapter imports %s", (specifier) => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/lib/storage/r2.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode(specifier));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when an adapter in a ui directory imports a gateway", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/lib/ui/thing.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/entities/user/gateway"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when an adapter imports a gateway via relative path", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/shared/lib/storage/r2.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("../../shared/gateway/runtime"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each(["@/shared/lib/utils", "@/shared/entities/user"])(
    "should not report when an adapter imports %s",
    (specifier) => {
      // Arrange
      const context = makeLayerContext("/repo/src/shared/lib/storage/r2.ts");
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode(specifier));

      // Assert
      expect(context.report).not.toHaveBeenCalled();
    }
  );

  it("should report when a route imports the session adapter via relative path", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("../../shared/lib/auth/session"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a route imports a banned specifier carrying the coverage suffix", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/api/avatars.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/lib/auth/session.entry"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a route imports a module whose trailing segment is not a coverage suffix", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/api/avatars.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/shared/lib/auth/session.helpers")
    );

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a route imports a module under a directory whose name ends in the coverage suffix", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/api/avatars.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/shared/lib/auth/session.entry/caller")
    );

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should report when a route imports a banned relative specifier carrying the coverage suffix", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("../../shared/lib/auth/session.entry")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a route imports another route's private directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/pages/index/_components/code-block/code-block")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a layout route imports a nested route's private directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/account/layout.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/pages/account/profile/_components/profile-page")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a shared component imports a route's private directory", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/widgets/header/components/header.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/pages/login/_components/sign-in-button")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when a route imports its own private directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("./_components/sign-in-button"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when the root route imports the private directory beside it", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/layout.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("./_components/root-layout"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should report when a nested route imports the root route's private directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/pages/_components/not-found"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should name the root route's own level when it reports a reach into it", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/pages/_components/not-found"));

    // Assert
    expect(context.report.mock.calls[0]?.[0].message).toBe(
      "A `_` directory is private to the route files directly in `src/pages/`. A second route reaching this module makes it shared, so move it out of `src/pages/` into `src/features/`, `src/domain/`, `src/data/` or `src/shared/`, whichever matches what it knows."
    );
  });

  it("should not report when a module in the root route's private directory imports its sibling", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/_components/root-layout.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("./not-found"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a module inside a private directory imports its sibling", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/account/profile/_components/profile-form/profile-form.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("../profile-page"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a route imports an underscore-prefixed file beside it", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/api/avatars.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("./_avatars"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a route imports an underscore-prefixed file of another route", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/pages/api/_avatar-limits"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a nested route imports its parent route's private directory", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/account/profile/settings/index.tsx"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/pages/account/profile/_components/profile-page")
    );

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a route imports a sibling route via relative path", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("../index/route"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a relative path escapes the src directory", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("../../../tools/helper"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when importing a bare package specifier", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("react"));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should return no visitors when the file is outside src", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/tools/oxlint-plugins/arch-rules.js"
    );

    // Act
    const visitors = rule.create(context);

    // Assert
    expect(visitors.ImportDeclaration).toBeUndefined();
  });

  it("should return no visitors when the file is not in a chain layer", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/router.tsx");

    // Act
    const visitors = rule.create(context);

    // Assert
    expect(visitors.ImportDeclaration).toBeUndefined();
  });

  it("should return no visitors when filename is unavailable", () => {
    // Arrange
    const context = makeLayerContext();

    // Act
    const visitors = rule.create(context);

    // Assert
    expect(visitors.ImportDeclaration).toBeUndefined();
  });

  it("should report when a banned module is re-exported via export-from", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ExportNamedDeclaration?.(importNode("void/db"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a banned module is re-exported via export-all", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ExportAllDeclaration?.(importNode("@/shared/lib/auth/session"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should not report when an export declaration has no source", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ExportNamedDeclaration?.({ source: null });

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when the import source value is not a string", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/login/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode(42));

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  const ROUTE = "/repo/src/pages/api/avatars.ts";
  const COMPONENT = "/repo/src/widgets/header/components/header.tsx";
  const ADAPTER = "/repo/src/shared/lib/storage/r2.ts";
  const ENTITY = "/repo/src/shared/entities/user/index.ts";
  const GATEWAY = "/repo/src/entities/user/gateway/index.ts";
  const PERSISTENCE =
    "Routes and components must not touch persistence. D1, R2 and the schema are owned by gateways.";
  const ENTITY_RESOURCE =
    "Entities import nothing from the layers above. D1, R2, the schema and the Worker's secrets belong to gateways.";
  const SESSION =
    "Routes and components must not resolve request authentication. Delegate to a gateway.";

  it.each([
    {
      filename: ROUTE,
      message: SESSION,
      specifier: "@/shared/lib/auth/session",
    },
    {
      filename: COMPONENT,
      message: SESSION,
      specifier: "@/shared/lib/auth/session",
    },
    { filename: ROUTE, message: PERSISTENCE, specifier: "void/db" },
    { filename: ROUTE, message: PERSISTENCE, specifier: "void/storage" },
    { filename: ROUTE, message: PERSISTENCE, specifier: "@auth-schema" },
    { filename: ROUTE, message: PERSISTENCE, specifier: "@auth-schema/users" },
    {
      filename: ROUTE,
      message:
        "Routes and components must not read the Worker's secrets. Delegate to a gateway.",
      specifier: "void/env",
    },
    {
      filename: ROUTE,
      message:
        "Routes and components must not access Cloudflare bindings directly. Delegate to a gateway.",
      specifier: "cloudflare:workers",
    },
    {
      filename: ROUTE,
      message:
        "Routes and components must not resolve request context directly. Delegate to a gateway.",
      specifier: "void/auth",
    },
    {
      filename: ADAPTER,
      message:
        "Adapters must not import routes. src/shared/lib is read by the layers above it.",
      specifier: "@/pages/login/route",
    },
    {
      filename: ADAPTER,
      message:
        "Adapters must not import gateways. A gateway reaches src/shared/lib, never the reverse.",
      specifier: "@/entities/user/gateway",
    },
    {
      filename: ADAPTER,
      message: "Adapters never import components.",
      specifier: "@/widgets/header/components/header",
    },
    { filename: ENTITY, message: ENTITY_RESOURCE, specifier: "void/db" },
    {
      filename: ENTITY,
      message:
        "Entities import nothing from the layers above. Routes are above entities.",
      specifier: "@/pages/login/route",
    },
    {
      filename: ENTITY,
      message:
        "Entities import nothing from the layers above. Gateways are above entities.",
      specifier: "@/entities/user/gateway",
    },
    {
      filename: ENTITY,
      message:
        "Entities import nothing from the layers above. A component reads entities, never the reverse.",
      specifier: "@/widgets/header/components/header",
    },
    {
      filename: ENTITY,
      message:
        "Entities import nothing from src/shared/lib, which sits above them with the platform adapters.",
      specifier: "@/shared/lib/utils",
    },
    {
      filename: GATEWAY,
      message: "Gateways must not import routes. Imports flow downward only.",
      specifier: "@/pages/login/route",
    },
    {
      filename: GATEWAY,
      message: "Gateways never import components.",
      specifier: "@/shared/ui/button",
    },
    {
      filename: "/repo/src/pages/login/index.tsx",
      message:
        "A `_` directory is private to `src/pages/index/`. A second route reaching this module makes it shared, so move it out of `src/pages/` into `src/features/`, `src/domain/`, `src/data/` or `src/shared/`, whichever matches what it knows.",
      specifier: "@/pages/index/_components/code-block/code-block",
    },
  ])(
    "should report on the import the reason its ban gives when $filename imports $specifier",
    ({ filename, message, specifier }) => {
      // Arrange
      const context = makeLayerContext(filename);
      const visitors = rule.create(context);
      const node = importNode(specifier);

      // Act
      visitors.ImportDeclaration?.(node);

      // Assert
      expect(context.report).toHaveBeenCalledExactlyOnceWith({ message, node });
    }
  );

  it.each([
    ["a middleware file", "/repo/src/middleware/02.current-user.ts"],
    ["an API route", "/repo/src/routes/api/avatars.ts"],
  ])(
    "should report persistence reached directly when %s imports it",
    (_label, filename) => {
      // Arrange
      const context = makeLayerContext(filename);
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode("void/db"));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it.each([
    ["a page", "/repo/src/pages/profile/index.tsx"],
    [
      "a page component",
      "/repo/src/pages/profile/_components/profile-page.tsx",
    ],
    ["a shared component", "/repo/src/widgets/header/components/header.tsx"],
  ])(
    "should report a gateway value import when %s, which runs in the browser, makes one",
    (_label, filename) => {
      // Arrange
      const context = makeLayerContext(filename);
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode("@/entities/user/gateway/read"));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it("should not report when a page imports a gateway's types alone", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/profile/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.({
      ...importNode("@/entities/user/gateway/read"),
      importKind: "type",
    });

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should not report when a page re-exports a gateway's types alone", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/profile/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ExportNamedDeclaration?.({
      ...importNode("@/entities/user/gateway/read"),
      exportKind: "type",
    });

    // Assert
    expect(context.report).not.toHaveBeenCalled();
  });

  it("should tell a page why a gateway is out of its reach when it imports one", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/profile/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/entities/user/gateway/read"));

    // Assert
    expect(context.report).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          "This module runs in the browser and a gateway runs only on the server. Reach it from the page's index.server.ts loader or action.",
      })
    );
  });

  it("should report when a page resolves the session itself", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/profile/index.tsx");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/shared/lib/auth/session/current-session")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a gateway imports a route's types", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/entities/user/gateway/read.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.({
      ...importNode("@/pages/profile/index.server"),
      importKind: "type",
    });

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it("should report when a page's entities import an adapter", () => {
    // Arrange
    const context = makeLayerContext(
      "/repo/src/pages/login/_entities/login-search.ts"
    );
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(importNode("@/shared/lib/utils"));

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  it.each([
    ["index.server.ts", "/repo/src/pages/profile/index.server.ts"],
    ["a JSX companion", "/repo/src/pages/profile/index.server.tsx"],
  ])(
    "should report persistence reached directly when %s imports it",
    (_label, filename) => {
      // Arrange
      const context = makeLayerContext(filename);
      const visitors = rule.create(context);

      // Act
      visitors.ImportDeclaration?.(importNode("void/db"));

      // Assert
      expect(context.report).toHaveBeenCalledOnce();
    }
  );

  it("should report when a page's server file resolves the session itself", () => {
    // Arrange
    const context = makeLayerContext("/repo/src/pages/profile/index.server.ts");
    const visitors = rule.create(context);

    // Act
    visitors.ImportDeclaration?.(
      importNode("@/shared/lib/auth/session/current-session")
    );

    // Assert
    expect(context.report).toHaveBeenCalledOnce();
  });

  describe("the layers named by a directory under src", () => {
    it.each([
      ["a plain module of its own feature", "./avatar-size.ts", 0],
      ["a component of its own feature", "./profile-form.tsx", 1],
    ])(
      "should count the reports when a feature's server module imports %s",
      (_label, specifier, count) => {
        expect(
          reportCount(
            "/repo/src/features/profile/save-profile.server.ts",
            specifier
          )
        ).toBe(count);
      }
    );

    it.each([
      ["a value of the data layer", "@/data/user/read", 1],
      ["the request runtime", "@/shared/infrastructure/runtime", 1],
      ["a server resource", "void/db", 1],
      ["a domain model", "@/domain/user", 0],
    ])(
      "should count the reports when a feature's plain module imports %s",
      (_label, specifier, count) => {
        expect(
          reportCount("/repo/src/features/login/outcome.ts", specifier)
        ).toBe(count);
      }
    );

    it.each([
      [
        "a feature's component",
        "/repo/src/features/profile/profile-form.tsx",
        "@/shared/infrastructure/runtime",
        1,
      ],
      [
        "a feature's component",
        "/repo/src/features/profile/profile-form.tsx",
        "@/shared/infrastructure/report-error",
        1,
      ],
      [
        "a feature's component",
        "/repo/src/features/login/sign-in-button.tsx",
        "@/shared/infrastructure/auth/client",
        0,
      ],
      [
        "a page",
        "/repo/src/pages/profile/index.tsx",
        "@/shared/infrastructure/runtime",
        1,
      ],
      [
        "a page's server file",
        "/repo/src/pages/profile/index.server.ts",
        "@/shared/infrastructure/runtime",
        0,
      ],
    ])(
      "should count the reports when %s at %s imports %s",
      (_label, filename, specifier, count) => {
        expect(reportCount(filename, specifier)).toBe(count);
      }
    );

    it.each([
      "@/shared/infrastructure/report-error",
      "@/shared/infrastructure/runtime",
    ])(
      "should tell a component to use a server module when it imports %s",
      (specifier) => {
        expect(
          messagesFor("/repo/src/features/profile/profile-form.tsx", specifier)
        ).toStrictEqual([
          "This module runs in the browser, and the request runtime and the error report run only on the server. Reach them from a server module.",
        ]);
      }
    );

    it("should tell a route to delegate when it resolves the session through the infrastructure", () => {
      expect(
        messagesFor(
          "/repo/src/pages/login/index.tsx",
          "@/shared/infrastructure/auth/session/caller"
        )
      ).toStrictEqual([
        "Routes and components must not resolve request authentication. Delegate to a gateway.",
      ]);
    });

    it("should name the infrastructure when a domain model imports it", () => {
      expect(
        messagesFor(
          "/repo/src/domain/user.ts",
          "@/shared/infrastructure/runtime"
        )
      ).toStrictEqual([
        "Entities import nothing from src/shared/infrastructure, which connects to what runs outside the app.",
      ]);
    });

    it("should not report when a feature's component imports a module whose name only starts with server", () => {
      expect(
        reportCount(
          "/repo/src/features/profile/profile-form.tsx",
          "./profile.serverless.ts"
        )
      ).toBe(0);
    });

    it.each([
      [
        "a feature's component",
        "/repo/src/features/profile/profile-form.tsx",
        "void/db",
      ],
      [
        "a feature's plain module",
        "/repo/src/features/login/outcome.ts",
        "void/storage",
      ],
      ["a domain model", "/repo/src/domain/user.ts", "void/db"],
    ])(
      "should report when %s imports a server resource",
      (_label, filename, specifier) => {
        expect(reportCount(filename, specifier)).toBe(1);
      }
    );

    it.each([
      ["a value of a feature's server module", "./save-profile.server.ts"],
      [
        "a feature's server module named without its extension",
        "./save-profile.server",
      ],
      ["a value of the data layer", "@/data/user/read"],
      ["the data layer's directory", "@/data"],
      [
        "the session through the infrastructure",
        "@/shared/infrastructure/auth/session/caller",
      ],
    ])(
      "should report when a feature's component imports %s",
      (_label, specifier) => {
        expect(
          reportCount("/repo/src/features/profile/profile-form.tsx", specifier)
        ).toBe(1);
      }
    );

    it("should not report when a feature's component imports a data type", () => {
      expect(
        reportCount(
          "/repo/src/features/profile/profile-form.tsx",
          "@/data/user/read",
          true
        )
      ).toBe(0);
    });

    it.each([
      ["a server resource", "void/db"],
      ["the data layer", "@/data/user/read"],
      ["a domain model", "@/domain/user"],
    ])(
      "should not report when a feature's server module imports %s",
      (_label, specifier) => {
        expect(
          reportCount(
            "/repo/src/features/profile/save-profile.server.ts",
            specifier
          )
        ).toBe(0);
      }
    );

    it.each([
      ["the data layer", "@/data/user/read"],
      ["a feature's component", "@/features/profile/profile-form.tsx"],
      ["the infrastructure", "@/shared/infrastructure/runtime"],
    ])("should report when a domain model imports %s", (_label, specifier) => {
      expect(reportCount("/repo/src/domain/user.ts", specifier)).toBe(1);
    });

    it.each([
      ["a page", "@/pages/profile/index.tsx"],
      ["a feature's component", "@/features/profile/profile-form.tsx"],
    ])("should report when the data layer imports %s", (_label, specifier) => {
      expect(reportCount("/repo/src/data/user/read.ts", specifier)).toBe(1);
    });

    it("should report when the infrastructure imports the data layer", () => {
      expect(
        reportCount(
          "/repo/src/shared/infrastructure/runtime.ts",
          "@/data/user/read"
        )
      ).toBe(1);
    });

    it("should report when a route resolves the session through the infrastructure", () => {
      expect(
        reportCount(
          "/repo/src/pages/login/index.tsx",
          "@/shared/infrastructure/auth/session/caller"
        )
      ).toBe(1);
    });
  });
});
