import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
} from "./file-paths.js";
import { layerOf } from "./layers.js";

// A route file and a component are both reached through the browser build, so
// they carry the same bans.
const SESSION_MESSAGE =
  "Routes and components must not resolve request authentication. Delegate to a gateway.";

const BROWSER_PATH_BANS = [
  {
    message: SESSION_MESSAGE,
    target: "src/shared/infrastructure/auth/session",
  },
];

const SERVER_RUNTIME_MESSAGE =
  "This module runs in the browser, and the request runtime and the error report run only on the server. Reach them from a server module.";

// What a module that reaches the browser bundle may not import, beyond what a
// route may not: the server's request runtime, which sits beside the browser's
// auth client in src/shared/infrastructure.
const BROWSER_BUNDLE_PATH_BANS = [
  ...BROWSER_PATH_BANS,
  {
    message: SERVER_RUNTIME_MESSAGE,
    target: "src/shared/infrastructure/runtime",
  },
  {
    message: SERVER_RUNTIME_MESSAGE,
    target: "src/shared/infrastructure/report-error",
  },
];

const PERSISTENCE_MESSAGE =
  "Routes and components must not touch persistence. D1, R2 and the schema are owned by gateways.";

// What Void hands the Worker: D1, R2, the schema and the secrets. Each is
// reached by a bare specifier, which resolves to no `src/` path, so no path ban
// sees it.
const SERVER_RESOURCE_BANS = [
  { message: PERSISTENCE_MESSAGE, source: "void/db" },
  { message: PERSISTENCE_MESSAGE, source: "void/storage" },
  { message: PERSISTENCE_MESSAGE, source: "@auth-schema" },
  {
    message:
      "Routes and components must not read the Worker's secrets. Delegate to a gateway.",
    source: "void/env",
  },
];

const BROWSER_EXTERNAL_BANS = [
  ...SERVER_RESOURCE_BANS,
  {
    message:
      "Routes and components must not access Cloudflare bindings directly. Delegate to a gateway.",
    source: "cloudflare:workers",
  },
  {
    message:
      "Routes and components must not resolve request context directly. Delegate to a gateway.",
    source: "void/auth",
  },
];

// A page and a component run in the browser, and a gateway only on the server.
// A type import leaves nothing in the bundle, so it passes.
const BROWSER_GATEWAY_BAN = {
  layer: "gateway",
  message:
    "This module runs in the browser and a gateway runs only on the server. Reach it from the page's index.server.ts loader or action.",
  values: true,
};

// What each layer may not import. `paths` names a target by where it sits,
// `layers` by what `layerOf` calls it, which is what reaches every path of
// that layer at once, and `externals` by its bare specifier.
const LAYER_RULES_BY_ROUTE = {
  adapter: {
    layers: [
      {
        layer: "route",
        message:
          "Adapters must not import routes. src/shared/lib and src/shared/infrastructure are read by the layers above them.",
      },
      {
        layer: "gateway",
        message:
          "Adapters must not import gateways. A gateway reaches src/shared/lib and src/shared/infrastructure, never the reverse.",
      },
      { layer: "component", message: "Adapters never import components." },
    ],
  },
  component: {
    externals: BROWSER_EXTERNAL_BANS,
    layers: [BROWSER_GATEWAY_BAN],
    paths: BROWSER_BUNDLE_PATH_BANS,
  },
  entity: {
    externals: SERVER_RESOURCE_BANS.map(({ source }) => ({
      message:
        "Entities import nothing from the layers above. D1, R2, the schema and the Worker's secrets belong to gateways.",
      source,
    })),
    layers: [
      {
        layer: "route",
        message:
          "Entities import nothing from the layers above. Routes are above entities.",
      },
      {
        layer: "gateway",
        message:
          "Entities import nothing from the layers above. Gateways are above entities.",
      },
      {
        layer: "component",
        message:
          "Entities import nothing from the layers above. A component reads entities, never the reverse.",
      },
    ],
    paths: [
      {
        message:
          "Entities import nothing from src/shared/lib, which sits above them with the platform adapters.",
        target: "src/shared/lib",
      },
      {
        message:
          "Entities import nothing from src/shared/infrastructure, which connects to what runs outside the app.",
        target: "src/shared/infrastructure",
      },
    ],
  },
  gateway: {
    layers: [
      {
        layer: "route",
        message: "Gateways must not import routes. Imports flow downward only.",
      },
      { layer: "component", message: "Gateways never import components." },
    ],
  },
  // A feature's plain module, which its components and its server modules
  // both read, so it carries a component's bans and a gateway may read it.
  module: {
    externals: BROWSER_EXTERNAL_BANS,
    layers: [BROWSER_GATEWAY_BAN],
    paths: BROWSER_BUNDLE_PATH_BANS,
  },
  page: {
    externals: BROWSER_EXTERNAL_BANS,
    layers: [BROWSER_GATEWAY_BAN],
    paths: BROWSER_BUNDLE_PATH_BANS,
  },
  route: {
    externals: BROWSER_EXTERNAL_BANS,
    paths: BROWSER_PATH_BANS,
  },
};

// A page is the browser half of a route, so whatever may not import a route
// may not import a page either.
const LAYER_RULES = Object.fromEntries(
  Object.entries(LAYER_RULES_BY_ROUTE).map(([layer, rules]) => [
    layer,
    {
      externals: rules.externals,
      paths: rules.paths,
      layers: rules.layers?.flatMap((ban) =>
        ban.layer === "route" ? [ban, { ...ban, layer: "page" }] : [ban]
      ),
    },
  ])
);

const PRIVATE_DIRECTORY_PREFIX = "_";

const ROUTES_ROOT = "src/pages";

/**
 * The directory that owns the first `_` directory on this path, or `null` when
 * the path holds none.
 *
 * The last segment is a module name rather than a directory, so a `_` file such
 * as `src/pages/_not-found.tsx` owns nothing.
 */
const privateOwnerOf = (srcPath) => {
  const segments = srcPath.split("/");

  const index = segments
    .slice(0, -1)
    .findIndex((segment) => segment.startsWith(PRIVATE_DIRECTORY_PREFIX));

  return index === -1 ? null : segments.slice(0, index).join("/");
};

/**
 * Whether a module at `importerPath` may read one owned by `ownerPath`.
 *
 * A deeper owner is one route's directory, and every module under it shares
 * that route. `src/pages` is the URL space rather than a route, so its `_`
 * directories are read by the route files sitting directly in it (`layout.tsx`)
 * and by the modules inside a `_` directory at that level; `src/pages/login/
 * index.tsx` is a second route reaching in.
 */
const mayReadPrivate = (importerPath, ownerPath) => {
  if (!importerPath.startsWith(`${ownerPath}/`)) {
    return false;
  }

  if (ownerPath !== ROUTES_ROOT) {
    return true;
  }

  const rest = importerPath.slice(ownerPath.length + 1);

  return !rest.includes("/") || rest.startsWith(PRIVATE_DIRECTORY_PREFIX);
};

const layerBoundaries = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);

    if (srcPath === null) {
      return {};
    }

    const rules = LAYER_RULES[layerOf(srcPath)];

    if (rules === undefined) {
      return {};
    }

    const findViolationMessage = (specifier, isTypeOnly) => {
      const externalViolation = rules.externals?.find(
        (ban) =>
          specifier === ban.source || specifier.startsWith(`${ban.source}/`)
      );

      if (externalViolation !== undefined) {
        return externalViolation.message;
      }

      const target = resolveImportTarget(srcPath, specifier);

      if (target === null) {
        return null;
      }

      const pathViolation = rules.paths?.find(
        (ban) => target === ban.target || target.startsWith(`${ban.target}/`)
      );

      if (pathViolation !== undefined) {
        return pathViolation.message;
      }

      const targetLayer = layerOf(target);

      const layerViolation = rules.layers?.find(
        (ban) =>
          ban.layer === targetLayer && !(ban.values === true && isTypeOnly)
      );

      if (layerViolation !== undefined) {
        return layerViolation.message;
      }

      const owner = privateOwnerOf(target);

      if (owner === null || mayReadPrivate(srcPath, owner)) {
        return null;
      }

      const scope =
        owner === ROUTES_ROOT
          ? `the route files directly in \`${owner}/\``
          : `\`${owner}/\``;

      return `A \`_\` directory is private to ${scope}. A second route reaching this module makes it shared, so move it out of \`src/pages/\` into \`src/features/\`, \`src/domain/\`, \`src/data/\` or \`src/shared/\`, whichever matches what it knows.`;
    };

    return importVisitorsOf(({ isTypeOnly, node, specifier }) => {
      const message = findViolationMessage(specifier, isTypeOnly);

      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default layerBoundaries;
