import path from "node:path";

const SOURCE_EXTENSION = /\.(?:tsx?|jsx?)$/u;

const TEST_STEM_SUFFIX = /\.(?:test|spec)$/u;

const SRC_MARKER = "/src/";

/** The path of the file being linted, or `undefined` when the linter supplies none. */
export const filenameOf = (context) =>
  context.filename ?? context.getFilename?.();

/** The file's path from `src/` down, or `null` when it sits outside `src/`. */
export const srcPathOf = (context) => {
  const filename = filenameOf(context);
  if (!filename) {
    return null;
  }
  const srcIndex = filename.lastIndexOf(SRC_MARKER);
  if (srcIndex === -1) {
    return null;
  }
  return filename.slice(srcIndex + 1);
};

export const stripSourceExtension = (sourcePath) =>
  sourcePath.replace(SOURCE_EXTENSION, "");

/** Whether a path with its source extension stripped names a test file. */
export const isTestStem = (stem) => TEST_STEM_SUFFIX.test(stem);

// `*.entry` は coverage 規約が付ける接尾辞で、モジュールの置き場所を
// 変えないので、解決したパスから落とす。
const COVERAGE_NAME_SUFFIX = /\.entry$/u;

/** A file name with its source extension and its test suffix stripped. */
export const toModuleStem = (fileName) =>
  stripSourceExtension(fileName).replace(TEST_STEM_SUFFIX, "");

/**
 * The `src/`-relative path an import specifier names from the module at
 * `importerSrcPath`, or `null` for a package specifier.
 */
export const resolveImportTarget = (importerSrcPath, specifier) => {
  if (specifier.startsWith("@/")) {
    return path.posix
      .join("src", specifier.slice(2))
      .replace(COVERAGE_NAME_SUFFIX, "");
  }
  if (specifier.startsWith(".")) {
    const importerDir = path.posix.dirname(importerSrcPath);
    return path.posix
      .join(importerDir, specifier)
      .replace(COVERAGE_NAME_SUFFIX, "");
  }
  return null;
};

/**
 * @typedef {object} ImportFound
 * @property {boolean} isTypeOnly Whether the statement brings in types alone.
 * @property {object} node The import or re-export node, for a report to anchor on.
 * @property {string} specifier The module the statement names, as written.
 */

/**
 * @typedef {object} ImportVisitors
 * @property {(node: object) => void} [ExportAllDeclaration] Checks `export * from`.
 * @property {(node: object) => void} [ExportNamedDeclaration] Checks `export { x } from`.
 * @property {(node: object) => void} [ImportDeclaration] Checks a static import.
 * @property {(node: object) => void} [ImportExpression] Checks a dynamic `import()`.
 */

/**
 * Visitors that hand `check` every import and re-export a module makes: its
 * node, its specifier, and whether it brings in types alone.
 *
 * @param {(found: ImportFound) => void} check Receives each statement that names a module.
 * @returns {Required<ImportVisitors>} One visitor per kind of import statement.
 */
export const importVisitorsOf = (check) => {
  const visit = (node) => {
    const { source } = node;
    if (!source || typeof source.value !== "string") {
      return;
    }
    check({
      isTypeOnly: node.importKind === "type" || node.exportKind === "type",
      node,
      specifier: source.value,
    });
  };
  return {
    ExportAllDeclaration: visit,
    ExportNamedDeclaration: visit,
    ImportDeclaration: visit,
    ImportExpression: visit,
  };
};
