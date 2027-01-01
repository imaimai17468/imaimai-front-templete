import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
} from "./file-paths.js";
import { routeRootOf } from "./layers.js";

/**
 * Why an import from `importerPath` to `targetPath` breaks the placement, or
 * `null` where it does not. `src/pages/`, `src/routes/` and `src/middleware/`
 * sit above everything else under `src/`, so a module outside them never reads
 * one of them; what both sides need moves out of the directory Void reads.
 */
export const describeRouteRootImport = (importerPath, targetPath) => {
  const targetRoot = routeRootOf(targetPath);

  if (targetRoot === null || routeRootOf(importerPath) !== null) {
    return null;
  }

  return `\`${importerPath}\` imports \`${targetRoot}/\`. Only \`src/pages/\`, \`src/routes/\` and \`src/middleware/\` read each other, so move what both need out of \`${targetRoot}/\`.`;
};

const noRouteRootImports = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);

    if (srcPath === null || routeRootOf(srcPath) !== null) {
      return {};
    }

    return importVisitorsOf(({ node, specifier }) => {
      // A package specifier resolves to `null`, which names no route root.
      const message = describeRouteRootImport(
        srcPath,
        String(resolveImportTarget(srcPath, specifier))
      );

      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default noRouteRootImports;
