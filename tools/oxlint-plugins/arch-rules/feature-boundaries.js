import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
} from "./file-paths.js";
import { featureOf, routeRootOf } from "./layers.js";

/**
 * Why an import from `importerPath` to `targetPath` crosses a feature's edge,
 * or `null` where it does not. A feature is read by its own modules and by the
 * directories Void reads by file name, which compose features into pages; one
 * feature never reads another, and nothing below the features reads one.
 */
export const describeFeatureImport = (importerPath, targetPath) => {
  const targetFeature = featureOf(targetPath);

  if (targetFeature === null || routeRootOf(importerPath) !== null) {
    return null;
  }

  const importerFeature = featureOf(importerPath);

  if (importerFeature === targetFeature) {
    return null;
  }

  if (importerFeature === null) {
    return `\`${importerPath}\` imports the feature \`${targetFeature}\`. A feature is read by its own modules and by \`src/pages/\`, \`src/routes/\` and \`src/middleware/\`, so move what both need into \`src/domain/\`, \`src/data/\` or \`src/shared/\`.`;
  }

  return `The feature \`${importerFeature}\` imports the feature \`${targetFeature}\`. Features never read each other: compose them in \`src/pages/\`, or move what both need into \`src/domain/\`, \`src/data/\` or \`src/shared/\`.`;
};

const featureBoundaries = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);

    if (srcPath === null) {
      return {};
    }

    return importVisitorsOf(({ node, specifier }) => {
      const message = describeFeatureImport(
        srcPath,
        String(resolveImportTarget(srcPath, specifier))
      );

      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default featureBoundaries;
