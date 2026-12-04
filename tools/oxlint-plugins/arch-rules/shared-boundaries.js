import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
} from "./file-paths.js";
import { routeRootOf } from "./layers.js";

const SHARED_PREFIX = "src/shared/";

/**
 * Why an import from `importerPath` to `targetPath` breaks the placement, or
 * `null` where it does not. Only `src/shared/` is checked: it holds what two
 * or more places use, so it never reads a page, a route or a middleware.
 */
export const describeSharedViolation = (importerPath, targetPath) => {
  const routeRoot = routeRootOf(targetPath);
  if (!importerPath.startsWith(SHARED_PREFIX) || routeRoot === null) {
    return null;
  }
  return `\`src/shared/\` imports \`${routeRoot}/\`. What \`src/shared/\` holds is used from two or more places and reads none of them, so move what both need into \`src/shared/\`.`;
};

const sharedBoundaries = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);
    if (srcPath === null) {
      return {};
    }
    return importVisitorsOf(({ node, specifier }) => {
      // A package specifier resolves to `null`, which names no app directory.
      const message = describeSharedViolation(
        srcPath,
        String(resolveImportTarget(srcPath, specifier))
      );
      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default sharedBoundaries;
