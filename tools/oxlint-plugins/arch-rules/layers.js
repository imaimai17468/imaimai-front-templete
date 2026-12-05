// A file's layer is the innermost role directory on its path, so one entry
// reaches `src/gateway/user/read.ts` and `src/pages/login/_gateway/read.ts`
// alike. The `_` spellings are the same directories inside `src/pages/`, where
// the prefix keeps Void from reading them as pages.
const ROLE_BY_SEGMENT = new Map([
  ["_components", "component"],
  ["_entities", "entity"],
  ["_gateway", "gateway"],
  ["components", "component"],
  ["entities", "entity"],
  ["gateway", "gateway"],
]);

// The layers named by a directory directly under `src/`: the data's shape and
// its rules, and the reads and writes no single feature owns.
const ROLE_BY_ROOT = new Map([
  ["src/domain", "entity"],
  ["src/data", "gateway"],
]);

const FEATURES_ROOT = "src/features";

// A module inside a feature that runs on the server alone, which the import
// path names with or without its extension.
const SERVER_MODULE = /\.server(?:\.|$)/u;

const isUnder = (srcPath, root) =>
  srcPath === root || srcPath.startsWith(`${root}/`);

/**
 * The feature a `src/`-relative path sits in, as the directory name directly
 * under `src/features/`, or `null` outside them.
 */
export const featureOf = (srcPath) =>
  srcPath.startsWith(`${FEATURES_ROOT}/`) ? srcPath.split("/")[2] : null;

// The directories Void reads by file name: pages, API routes and request
// middleware.
const ROUTE_ROOTS = ["src/pages", "src/routes", "src/middleware"];

/**
 * The directory Void reads by file name that a `src/`-relative path sits in,
 * or `null` outside them. The directory itself counts, because an import can
 * name it without a trailing segment (`@/pages`).
 */
export const routeRootOf = (srcPath) =>
  ROUTE_ROOTS.find(
    (root) => srcPath === root || srcPath.startsWith(`${root}/`)
  ) ?? null;

const roleOf = (segments) =>
  ROLE_BY_SEGMENT.get(
    segments.findLast((segment) => ROLE_BY_SEGMENT.has(segment))
  ) ?? null;

/** Which layer a `src/`-relative path sits in, or `null` for none. */
export const layerOf = (srcPath) => {
  const role = roleOf(srcPath.split("/"));
  if (role !== null) {
    return role;
  }
  const rootRole = [...ROLE_BY_ROOT].find(([root]) => isUnder(srcPath, root));
  if (rootRole !== undefined) {
    return rootRole[1];
  }
  // A feature is flat, so its modules are told apart by name: a server module,
  // a component, and a plain module that both of them may read.
  if (featureOf(srcPath) !== null) {
    if (SERVER_MODULE.test(srcPath)) {
      return "gateway";
    }
    return srcPath.endsWith(".tsx") ? "component" : "module";
  }
  // shadcn CLI output. `components.json` writes to this one path, so the
  // exception is anchored to it rather than to the segment name, which would
  // also take a `ui/` directory somewhere else out of its own layer.
  if (srcPath.startsWith("src/shared/ui/")) {
    return "component";
  }
  if (
    srcPath.startsWith("src/shared/lib/") ||
    srcPath.startsWith("src/shared/infrastructure/")
  ) {
    return "adapter";
  }
  // A page module Void ships to the browser, where its `.server` companion
  // (`index.server.ts`, or `.tsx` and the other extensions Void reads) runs on
  // the server alone.
  if (srcPath.startsWith("src/pages/") && !SERVER_MODULE.test(srcPath)) {
    return "page";
  }
  if (routeRootOf(srcPath) !== null) {
    return "route";
  }
  return null;
};
