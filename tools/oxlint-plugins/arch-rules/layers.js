// A file's layer is the innermost role directory on its path, so one entry
// reaches `src/shared/gateway/user/read.ts` and `src/pages/login/_gateway/read.ts`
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
  // shadcn CLI output. `components.json` writes to this one path, so the
  // exception is anchored to it rather than to the segment name, which would
  // also take a `ui/` directory somewhere else out of its own layer.
  if (srcPath.startsWith("src/shared/ui/")) {
    return "component";
  }
  if (srcPath.startsWith("src/shared/lib/")) {
    return "adapter";
  }
  // A page module Void ships to the browser, where its `.server` companion
  // (`index.server.ts`, or `.tsx` and the other extensions Void reads) runs on
  // the server alone.
  if (srcPath.startsWith("src/pages/") && !srcPath.includes(".server.")) {
    return "page";
  }
  if (routeRootOf(srcPath) !== null) {
    return "route";
  }
  return null;
};
