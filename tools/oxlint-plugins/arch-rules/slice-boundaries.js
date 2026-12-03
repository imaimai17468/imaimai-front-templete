import {
  importVisitorsOf,
  resolveImportTarget,
  srcPathOf,
  toModuleStem,
} from "./file-paths.js";

// Feature-Sliced Design's layers from the bottom up. A module imports only from
// the layers below its own, and every layer above `shared` is cut into slices
// that do not import each other.
const LAYERS = ["shared", "entities", "features", "widgets"];

/** The layer that holds no slices, so its modules read each other freely. */
const UNSLICED_LAYER = "shared";

// The directories Void reads by file name sit above every layer, so a layer
// module never imports them. What they import sits at or below them.
const APP_ROOTS = new Set(["pages", "routes", "middleware"]);

const APP_RANK = LAYERS.length;

/**
 * Where a `src/`-relative path sits among the layers, or `null` outside them.
 * The slice is `null` in `shared`, in the app, and for a bare layer directory.
 * A slice is named by its stem, so a file directly in a sliced layer and its
 * test sit in one slice.
 */
export const locateInLayers = (srcPath) => {
  const [root, layer, slice] = srcPath.split("/");
  if (root !== "src") {
    return null;
  }
  if (APP_ROOTS.has(layer)) {
    return { layer, rank: APP_RANK, slice: null };
  }
  const rank = LAYERS.indexOf(layer);
  if (rank === -1) {
    return null;
  }
  if (layer === UNSLICED_LAYER || slice === undefined) {
    return { layer, rank, slice: null };
  }
  return { layer, rank, slice: toModuleStem(slice) };
};

const formatPlace = (place) => {
  if (place.slice === null) {
    return `${place.layer}/`;
  }
  return `${place.layer}/${place.slice}/`;
};

const describeUpwardImport = (importer, target) => {
  const route =
    importer.layer === UNSLICED_LAYER
      ? "so move what both need into `shared`"
      : `so move what both need down to \`${importer.layer}\` or lower`;
  return `\`${formatPlace(importer)}\` imports \`${formatPlace(target)}\`, a layer above it. A layer imports only from the layers below it, ${route}.`;
};

/**
 * Why an import from `importerPath` to `targetPath` breaks the layering, or
 * `null` where it does not.
 */
export const describeSliceViolation = (importerPath, targetPath) => {
  const importer = locateInLayers(importerPath);
  const target = locateInLayers(targetPath);
  if (importer === null || target === null) {
    return null;
  }
  if (target.rank > importer.rank) {
    return describeUpwardImport(importer, target);
  }
  if (target.layer !== importer.layer || target.slice === importer.slice) {
    return null;
  }
  if (target.slice === null) {
    return `\`${formatPlace(importer)}\` imports the \`${target.layer}/\` layer as a whole. Import the slice it needs, or move what both need to a lower layer.`;
  }
  return `\`${formatPlace(importer)}\` imports \`${formatPlace(target)}\`, another slice of the same layer. Slices on one layer do not import each other, so move what both need to a lower layer.`;
};

const sliceBoundaries = {
  /** @returns {import("./file-paths.js").ImportVisitors} The visitors oxlint runs on this file. */
  create(context) {
    const srcPath = srcPathOf(context);
    if (srcPath === null) {
      return {};
    }
    return importVisitorsOf(({ node, specifier }) => {
      const target = resolveImportTarget(srcPath, specifier);
      if (target === null) {
        return;
      }
      const message = describeSliceViolation(srcPath, target);
      if (message !== null) {
        context.report({ message, node });
      }
    });
  },
};

export default sliceBoundaries;
