import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
} from "./file-paths.js";
import { domainRootOf } from "./layers.js";

const SHARED_PREFIX = "src/shared/";

/**
 * Why an import from `importerPath` to `targetPath` lets `src/shared/` know
 * the domain, or `null` where it does not. `src/shared/` holds only what knows
 * no domain, so it reads no domain model and no data access.
 */
export const describeSharedDomainImport = (importerPath, targetPath) => {
  const domainRoot = domainRootOf(targetPath);

  if (domainRoot === null) {
    return null;
  }

  return `\`${importerPath}\` imports \`${domainRoot}/\`. \`src/shared/\` holds what knows no domain, so move the module out of \`src/shared/\` into the directory that matches what it knows.`;
};

const sharedImportsNoDomain = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);

    if (srcPath === null || !srcPath.startsWith(SHARED_PREFIX)) {
      return {};
    }

    return importVisitorsOf(({ node, specifier }) => {
      // A package specifier resolves to `null`, which names no domain root.
      const message = describeSharedDomainImport(
        srcPath,
        String(resolveImportTarget(srcPath, specifier))
      );

      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default sharedImportsNoDomain;
