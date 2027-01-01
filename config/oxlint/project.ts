import type { DummyRuleMap } from "oxlint";
import { defineConfig } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import ultraciteReact from "ultracite/oxlint/react";
import ultraciteVitest from "ultracite/oxlint/vitest";
import { effectRules } from "./effect.ts";
import reactDoctor from "./react-doctor.ts";
import { restrictedClassPatterns } from "./restricted-classes.ts";

const CONFIG_FILES = "*.config.{js,ts,mjs,mts}";
const LINT_CONFIG_FILE = "config/oxlint/project.ts";

const SCRIPT_FILES = [
  "scripts/**",
  ".claude/skills/dispatch-run/scripts/**",
  ".github/scripts/**",
];

const FILES_VITEST_NEVER_LOADS = [CONFIG_FILES, ...SCRIPT_FILES];
const CLI_ENTRYPOINTS = [...SCRIPT_FILES, ".claude/hooks/**"];

/**
 * The layers of `src/` that hold the entities: the data's shape and the rules
 * about it that run no input or output, so they import only Effect's value
 * modules.
 */
const ENTITY_LAYERS = ["src/domain/**"];

const ENTITY_TESTS = ENTITY_LAYERS.map((layer) => `${layer}/*.test.ts`);

/** The layers of `src/` that import Effect. */
const EFFECT_LAYERS = [
  "src/data/**",
  "src/shared/infrastructure/**",
  // A feature's plain modules and its `*.server.ts` modules follow the Effect
  // rules whether or not they import Effect; its components never do.
  "src/features/**/*.ts",
  "src/shared/lib/**",
  ...ENTITY_LAYERS,
  "src/**/testing/**",
];

// The Effect idioms every layer that imports Effect follows, entities
// included. `no-fetch`, `no-js-date` and `no-node-imports` overlap
// `effect/noGlobals` and `effect/noNodeBuiltinImport`, so a file that needs one
// of those globals turns off the rule from both plugins.
const EFFECT_CODE_RULES = {
  "rules/no-sync-decode": "error",
  "rules/prefer-non-unknown-decode": "error",
  "rules/prefer-schema-format-validation": "error",
  "rules/require-tagged-data": "error",
  "rules/require-tagged-error": "error",
  "rules/require-top-level-decoder": "error",
  "rules/force-array-empty": "error",
  "rules/force-iterable-empty": "error",
  "rules/force-predicate": "error",
  "rules/force-string-empty": "error",
  "rules/no-direct-tag-access": "error",
  "rules/no-effect-runtime-run": "error",
  "rules/no-effect-subpath-import": "error",
  "rules/no-error-property-access": "error",
  "rules/no-fetch": "error",
  "rules/no-instanceof-error": "error",
  "rules/no-js-date": "error",
  "rules/no-node-imports": "error",
  "rules/no-opaque-instance-fields": "error",
  "rules/no-optional-error-cause": "error",
  "rules/prefer-is-nullish": "error",
} satisfies DummyRuleMap;

export default defineConfig({
  options: { typeAware: true, typeCheck: true },
  extends: [core, ultraciteReact, ultraciteVitest, antiSlop, reactDoctor],
  plugins: [
    "typescript",
    "unicorn",
    "oxc",
    "react",
    "vitest",
    "import",
    "jsx-a11y",
    "promise",
  ],
  jsPlugins: [
    "./tools/oxlint-plugins/style-rules.js",
    "./tools/oxlint-plugins/arch-rules.js",
    { name: "effect", specifier: "oxlint-plugin-effect/plugin" },
    { name: "react-doctor", specifier: "oxlint-plugin-react-doctor" },
    { name: "tailwindcss", specifier: "oxlint-tailwindcss" },
    { name: "shadcn", specifier: "@shadcn/lint" },
    { name: "@nkzw", specifier: "@nkzw/eslint-plugin" },
    { name: "rules", specifier: "@totto2727/oxlint" },
  ],
  settings: {
    tailwindcss: {
      entryPoint: "src/styles.css",
    },
  },
  categories: {
    correctness: "error",
    suspicious: "error",
    pedantic: "error",
    perf: "error",
    style: "error",
    restriction: "error",
    nursery: "error",
  },
  rules: {
    // Effect's generators stay anonymous: `Effect.fn("name")` and spans
    // carry the name.
    "func-names": ["error", "always", { generators: "never" }],
    "unicorn/prefer-string-raw": "error",
    "unicorn/prefer-top-level-await": "error",
    "typescript/no-require-imports": "error",
    "react/no-unknown-property": "error",
    "@nkzw/require-use-effect-arguments": "error",
    "rules/consistent-import-extension": "error",
    "rules/effect-tracing": ["error", "application"],
    "rules/no-effect-import-as": "error",
    "rules/no-import-from-barrel-package": "error",
    "rules/no-index-filename": "error",
    "rules/no-let": "error",
    "rules/no-local-export-list": "error",
    "rules/require-import-extension": "error",
    "rules/require-vitest-hooks": "error",
    "rules/no-bigint-literals": "error",
    "rules/no-eslint-disable-comments": "error",
    "rules/no-jsx-script-tag": "error",
    "rules/no-redundant-alias": "error",
    "rules/no-string-style": "error",
    "rules/no-unused-internal": "error",
    "rules/require-disable-reason": "error",
    complexity: "error",
    // @cloudflare/workers-types declares the global `Buffer` as `any`, and
    // that declaration wins over @types/node's, so a global use is unchecked.
    "no-restricted-globals": [
      "error",
      {
        message: 'Import it: `import { Buffer } from "node:buffer"`.',
        name: "Buffer",
      },
    ],
    "prefer-const": "error",
    "no-var": "error",
    "no-param-reassign": "error",
    "no-mutable-exports": "error",
    "prefer-readonly": "error",
    "@typescript-eslint/no-explicit-any": "error",
    "react/react-in-jsx-scope": "off",
    "react/rules-of-hooks": "error",
    "react/button-has-type": "error",
    "react/checked-requires-onchange-or-readonly": "error",
    "react/jsx-no-target-blank": "error",
    "react/no-array-index-key": "warn",
    "react/self-closing-comp": "error",
    "react/jsx-boolean-value": "error",
    "react/jsx-curly-brace-presence": "error",
    "react/jsx-no-useless-fragment": "error",
    "react/jsx-pascal-case": "error",
    eqeqeq: ["error", "always", { null: "ignore" }],
    "no-console": "warn",
    // `style` enables this alongside vitest/require-hook, which asks for the
    // opposite: setup at the top level trips require-hook, setup inside a
    // hook trips this. Dropping this one leaves require-hook coherent.
    "vitest/no-hooks": "off",
    "@typescript-eslint/ban-ts-comment": "error",
    "@typescript-eslint/no-non-null-assertion": "error",
    // Without the option the rule rewrites `<T>x` into `x as T` and lets
    // `as` through. `never` reports both forms and leaves `as const` and
    // `satisfies` alone.
    "@typescript-eslint/consistent-type-assertions": [
      "error",
      { assertionStyle: "never" },
    ],
    "@typescript-eslint/switch-exhaustiveness-check": "error",
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/consistent-type-imports": "error",
    "@typescript-eslint/consistent-type-exports": "error",
    "@typescript-eslint/no-unsafe-assignment": "error",
    "@typescript-eslint/no-unsafe-argument": "error",
    "@typescript-eslint/no-unsafe-call": "error",
    "@typescript-eslint/no-unsafe-member-access": "error",
    "@typescript-eslint/no-unsafe-return": "error",
    "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
    "@typescript-eslint/no-deprecated": "error",
    "@typescript-eslint/no-confusing-void-expression": "error",
    "@typescript-eslint/no-mixed-enums": "error",
    "@typescript-eslint/only-throw-error": "error",
    "@typescript-eslint/prefer-promise-reject-errors": "error",
    "@typescript-eslint/prefer-nullish-coalescing": "error",
    "@typescript-eslint/promise-function-async": "error",
    "@typescript-eslint/restrict-plus-operands": "error",
    "@typescript-eslint/strict-boolean-expressions": "error",
    "@typescript-eslint/strict-void-return": "error",
    "unicorn/throw-new-error": "error",
    "import/no-cycle": "error",
    // A stylesheet and a matcher registration are both read for what loading
    // them does, so they are the two specifiers with nothing to bind.
    "import/no-unassigned-import": [
      "error",
      { allow: ["**/*.css", "@testing-library/jest-dom/vitest"] },
    ],
    "react/jsx-no-constructed-context-values": "error",
    "vitest/no-conditional-in-test": "error",
    "style-rules/no-loops": "error",
    "tailwindcss/no-restricted-classes": [
      "error",
      { patterns: restrictedClassPatterns },
    ],
    "tailwindcss/no-conflicting-classes": "error",
    "tailwindcss/no-deprecated-classes": "error",
    "tailwindcss/no-duplicate-classes": "error",
    "tailwindcss/no-unknown-classes": "error",
    "tailwindcss/enforce-canonical": "error",
    "tailwindcss/no-unnecessary-arbitrary-value": "error",
    "tailwindcss/enforce-sort-order": "error",
    "tailwindcss/consistent-variant-order": "error",
    "tailwindcss/enforce-consistent-important-position": "error",
    "tailwindcss/no-unnecessary-whitespace": "error",
    "shadcn/no-restyle": ["error", { allow: ["layout"] }],
    "shadcn/no-inline-styles": "error",
    "shadcn/require-static-classes": "error",
    "arch-rules/layer-boundaries": "error",
    "arch-rules/feature-boundaries": "error",
    "arch-rules/no-size-props": "error",
    "react/no-multi-comp": "error",
    "arch-rules/route-imports-its-component": "error",
    "arch-rules/no-route-root-imports": "error",
    "arch-rules/shared-imports-no-domain": "error",
    "arch-rules/component-file-naming": "error",
    "arch-rules/no-app-module-mock": "error",
    // It reports `vi.mock` where `vi` is a global or comes from "vitest"; this
    // project imports it from "vite-plus/test", so it never fires here.
    // `arch-rules/no-app-module-mock` limits mocking instead, to modules
    // outside the app.
    "anti-slop/no-module-mocking": "off",
  },
  env: {
    builtin: true,
    browser: true,
    node: true,
  },
  ignorePatterns: [
    "node_modules",
    ".output",
    "dist",
    "build",
    ".void",
    ".cloudflare",
    // The web-security-audit skill keeps CommonJS validators, which trip the
    // rules above.
    ".claude/skills/web-security-audit",
  ],
  overrides: [
    {
      // A config object's key order carries meaning that alphabetical order
      // destroys: `plugins` runs in array order, a Vite config's blocks read
      // as lint, then fmt, then what Vite itself needs, and the lint config
      // reads from the presets it extends down to the per-path overrides.
      files: [CONFIG_FILES, LINT_CONFIG_FILE],
      rules: { "sort-keys": "off" },
    },
    {
      files: FILES_VITEST_NEVER_LOADS,
      rules: { "vitest/require-hook": "off" },
    },
    {
      // The scripts and hooks here are run as commands, so what they write
      // to stdout is the report their caller reads rather than leftover
      // debugging, and the hook tests beside them iterate for effect rather
      // than for a value, writing a scratch file per name. The remedy
      // `no-array-for-each` asks for is `for...of`, which
      // `style-rules/no-loops` forbids.
      files: CLI_ENTRYPOINTS,
      rules: {
        "no-console": "off",
        "unicorn/no-array-for-each": "off",
      },
    },
    {
      // A script drives a command and parses its JSON stdout, so `unknown`
      // is what the input actually is, and `Record<string, unknown>` is the
      // parsed shape a type guard narrows from: that covers
      // no-unknown-parameters and no-unsafe-dictionary-type.
      files: SCRIPT_FILES,
      rules: {
        "anti-slop/no-unknown-parameters": "off",
        "anti-slop/no-unsafe-dictionary-type": "off",
      },
    },
    {
      // A catch clause's value is unknown by the language. This module is
      // the boundary that turns it into a structured Workers Logs object,
      // and console.error is the sink that object is written to.
      files: ["src/shared/infrastructure/report-error.ts"],
      rules: {
        "anti-slop/no-unknown-parameters": "off",
        "no-console": "off",
      },
    },
    {
      files: ["config/vitest/setup.ts", "src/shared/testing/render.tsx"],
      rules: {
        // vitest.config.mts sets no `globals`, so the import is what defines
        // `vi` and `onTestFinished` in these two.
        "vitest/no-importing-vitest-globals": "off",
        "vitest/require-top-level-describe": "off",
      },
    },
    {
      // Void reads a directory's page from `index.tsx` and its loader and
      // actions from `index.server.ts`.
      files: ["src/pages/**/index.tsx", "src/pages/**/index.server.ts"],
      rules: { "rules/no-index-filename": "off" },
    },
    {
      files: ["**/*.d.ts"],
      rules: { "unicorn/require-module-specifiers": "off" },
    },
    {
      // Untyped ESLint-style plugin code walking an ESTree union. `typeof` is
      // the discriminator available here, and `no-loops` is dropped so that
      // `for...of` satisfies unicorn/no-array-for-each, whose only remedy the
      // rule otherwise forbids. The tests import the plugins' own `.js`
      // files, which consistent-import-extension would rename to `.ts`.
      files: ["tools/oxlint-plugins/**"],
      rules: {
        "anti-slop/no-runtime-typeof": "off",
        "rules/consistent-import-extension": "off",
        "style-rules/no-loops": "off",
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-argument": "off",
        "@typescript-eslint/no-unsafe-call": "off",
        "@typescript-eslint/no-unsafe-member-access": "off",
        "@typescript-eslint/no-unsafe-return": "off",
        "@typescript-eslint/strict-boolean-expressions": "off",
        "@typescript-eslint/unbound-method": "off",
      },
    },
    {
      // Effect's own rules. The scope is all of `src/` rather than the
      // layers that hold Effect today, because a glob naming layers leaves
      // the next one outside without reporting it.
      files: ["src/**"],
      rules: {
        ...effectRules,
        // These three ask for the `async`/`await` that
        // `effect/noAsyncFunction` reports, so no function that hands a
        // framework a Promise can satisfy both sides.
        // `promise-function-async` wants `async` on every function whose
        // return type is a Promise, `prefer-await-to-then` wants `await` in
        // place of the `.then` chains that replaced it, and
        // `prefer-await-to-callbacks` reports the error handler passed to
        // `Effect.catch` or `Effect.catchTag` once the function around it
        // stops being `async`. The Effect rule is the one this project
        // keeps: work that can be sequenced goes through `Effect.promise`
        // and `Effect.tryPromise`, and what is left passes a framework's
        // Promise straight through.
        "@typescript-eslint/promise-function-async": "off",
        "promise/prefer-await-to-then": "off",
        "promise/prefer-await-to-callbacks": "off",
      } satisfies DummyRuleMap,
    },
    {
      // Effect stays inside a feature's plain and server modules, the data
      // access, the domain and `src/shared/{lib,infrastructure}/`, so the
      // files that render, route, answer requests and define Workflows import
      // none of it. They take absence as the `null` or `undefined` that React
      // props, router context and query results carry, which
      // `effect/noNullish` would otherwise send back to `Option`. The scope is
      // all of `src/` minus those layers, so a new directory falls under it
      // without an edit, and `workflows/`, which Void reads at the root.
      files: ["src/**", "workflows/**"],
      excludeFiles: [...EFFECT_LAYERS],
      rules: {
        "effect/noNullish": "off",
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                regex: "^(?:effect|effect/.+|@effect/.+)$",
                message:
                  "Effect stays in a feature's .ts modules, src/data/, src/domain/, src/shared/lib/ and src/shared/infrastructure/. Take the plain value they export.",
              },
            ],
          },
        ],
      },
    },
    {
      // An entity runs no input or output, so it reads Effect's value modules
      // and none of the parts that build effects, services or layers. Its
      // tests may read all of Effect.
      files: ENTITY_LAYERS,
      excludeFiles: ENTITY_TESTS,
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                allowImportNames: [
                  "Array",
                  "BigDecimal",
                  "Boolean",
                  "Data",
                  "DateTime",
                  "Duration",
                  "Equal",
                  "Equivalence",
                  "Function",
                  "Iterable",
                  "Match",
                  "Number",
                  "Option",
                  "Order",
                  "Predicate",
                  "Record",
                  "Result",
                  "Schema",
                  "String",
                  "Struct",
                  "Tuple",
                  "flow",
                  "identity",
                  "pipe",
                ],
                message:
                  "An entity runs no input or output, so it reads Effect's value modules alone.",
                name: "effect",
              },
            ],
            patterns: [
              {
                regex: "^(?:effect/.+|@effect/.+)$",
                message:
                  "An entity runs no input or output, so it reads Effect's value modules alone.",
              },
            ],
          },
        ],
        "no-restricted-properties": [
          "error",
          {
            object: "DateTime",
            property: "nowUnsafe",
            message:
              "An entity runs no input or output, and `DateTime.nowUnsafe` reads the clock. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "isPastUnsafe",
            message:
              "An entity runs no input or output, and `DateTime.isPastUnsafe` reads the clock. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "isFutureUnsafe",
            message:
              "An entity runs no input or output, and `DateTime.isFutureUnsafe` reads the clock. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "zoneMakeLocal",
            message:
              "An entity runs no input or output, and `DateTime.zoneMakeLocal` reads the host's time zone. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "now",
            message:
              "An entity runs no input or output, and `DateTime.now` builds an Effect that reads the clock. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "nowInCurrentZone",
            message:
              "An entity runs no input or output, and `DateTime.nowInCurrentZone` builds an Effect that reads the clock. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "setZoneCurrent",
            message:
              "An entity runs no input or output, and `DateTime.setZoneCurrent` builds an Effect. Take the value as an argument.",
          },
          {
            object: "DateTime",
            property: "withCurrentZone",
            message:
              "An entity runs no input or output, and `DateTime.withCurrentZone` builds an Effect. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "decodeEffect",
            message:
              "An entity runs no input or output, and `Schema.decodeEffect` builds an Effect. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "decodeUnknownEffect",
            message:
              "An entity runs no input or output, and `Schema.decodeUnknownEffect` builds an Effect. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "encodeEffect",
            message:
              "An entity runs no input or output, and `Schema.encodeEffect` builds an Effect. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "encodeUnknownEffect",
            message:
              "An entity runs no input or output, and `Schema.encodeUnknownEffect` builds an Effect. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "decodePromise",
            message:
              "An entity runs no input or output, and `Schema.decodePromise` builds a Promise. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "decodeUnknownPromise",
            message:
              "An entity runs no input or output, and `Schema.decodeUnknownPromise` builds a Promise. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "encodePromise",
            message:
              "An entity runs no input or output, and `Schema.encodePromise` builds a Promise. Take the value as an argument.",
          },
          {
            object: "Schema",
            property: "encodeUnknownPromise",
            message:
              "An entity runs no input or output, and `Schema.encodeUnknownPromise` builds a Promise. Take the value as an argument.",
          },
        ],
      },
    },
    {
      // shadcn CLI output. These are the rules the CLI's own files trip,
      // so leaving them on means rewriting every generated file by hand after
      // each `shadcn add`.
      files: ["src/shared/ui/*.{ts,tsx}"],
      rules: {
        "react/no-multi-comp": "off",
        "rules/no-let": "off",
        "rules/no-local-export-list": "off",
        "tailwindcss/no-restricted-classes": "off",
        "func-style": "off",
        "react/function-component-definition": "off",
        "sort-keys": "off",
        "import/consistent-type-specifier-style": "off",
        "@typescript-eslint/consistent-type-definitions": "off",
        "no-negated-condition": "off",
        "unicorn/no-negated-condition": "off",
        "no-use-before-define": "off",
        "no-eq-null": "off",
        "tailwindcss/no-conflicting-classes": "off",
        "tailwindcss/no-deprecated-classes": "off",
        "tailwindcss/no-duplicate-classes": "off",
        "tailwindcss/no-unknown-classes": "off",
        "tailwindcss/enforce-canonical": "off",
        "tailwindcss/no-unnecessary-arbitrary-value": "off",
        "tailwindcss/enforce-sort-order": "off",
        "tailwindcss/consistent-variant-order": "off",
        "tailwindcss/enforce-consistent-important-position": "off",
        "tailwindcss/no-unnecessary-whitespace": "off",
        "shadcn/no-restyle": "off",
      },
    },
    {
      // The rule's own message exempts a platform adapter, and this module is
      // the avatar directory's: it holds the R2 binding and is the single
      // place `crypto` is read. Effect's `Random` reaches the same global for
      // its seed, so no layer removes it.
      files: ["src/data/user/avatar/bucket.ts"],
      rules: { "effect/noGlobals": "off" },
    },
    {
      // The one dynamic import here loads react-grab in dev only, so binding
      // it to a name would keep the dev tool reachable from the production
      // bundle's module graph.
      files: ["src/pages/_components/root-layout.tsx"],
      rules: { "effect/noDynamicImports": "off" },
    },
    {
      // Effect declares a service and each failure it raises as a class, so
      // one module here holds a `Context.Service` plus a `Schema.TaggedError`
      // per failure. `throw-new-error` reads the
      // `Schema.TaggedError<T>()("Tag", {})` call such a class extends as an
      // Error construction missing `new`, and its fix inserts `new` into the
      // `extends` clause, which then does not compile.
      files: [
        "src/data/**",
        "src/features/**/*.server.ts",
        "src/features/**/*.server.*.ts",
        "src/features/login/dev.ts",
        "src/shared/infrastructure/runtime.ts",
        "src/shared/testing/defect.ts",
      ],
      rules: {
        "max-classes-per-file": "off",
        "unicorn/throw-new-error": "off",
      },
    },
    {
      // prefer-import-in-mock asks for `vi.mock(import("./x"), …)`, whose
      // argument `effect/noDynamicImports` reports as an inline dynamic
      // import. The Effect rule is the one this project keeps, so the path
      // stays a string. The Effect rules are scoped to `src/**` above, so
      // the exemption stops there too. no-standalone-expect does not know
      // `@effect/vitest`'s `it.effect` as a test block and reads each
      // `expect` in one as standing outside a test. `ultracite/oxlint/vitest`
      // sets both rules inside an override of its own, which the top-level
      // `rules` above cannot reach.
      files: ["src/**/*.test.ts", "src/**/*.test.tsx"],
      rules: {
        "vitest/no-standalone-expect": [
          "error",
          { additionalTestBlockFunctions: ["it.effect", "it.effect.each"] },
        ],
        "vitest/prefer-import-in-mock": "off",
      },
    },
    {
      files: [...EFFECT_LAYERS],
      rules: EFFECT_CODE_RULES,
    },
    {
      // Where the request handler hands an Effect's result back to the
      // framework as a Promise.
      files: ["src/shared/infrastructure/runtime.ts"],
      rules: { "rules/no-effect-runtime-run": "off" },
    },
    {
      // Where the avatar-cleanup Workflow hands an Effect's result back to
      // Cloudflare, which awaits a Promise from the Workflow's run and from
      // each step's callback.
      files: ["src/features/profile/avatar-cleanup-workflow.server.ts"],
      rules: { "rules/no-effect-runtime-run": "off" },
    },
    {
      // Where the dev sign-in hands an Effect's result back to the sign-in
      // button, which awaits a Promise.
      files: ["src/features/login/dev.ts"],
      rules: { "rules/no-effect-runtime-run": "off" },
    },
    {
      // Where an oracle's driver hands its run back to `oracleProperty`
      // from `@tanstack/oracles`, which awaits a Promise.
      files: ["src/shared/testing/oracle-run.ts"],
      rules: { "rules/no-effect-runtime-run": "off" },
    },
    {
      // The one place a test fixture writes `null`, for a nullable field left
      // empty.
      files: ["src/shared/testing/absent-field.ts"],
      rules: { "effect/noNullish": "off" },
    },
    {
      // Standard Schema's `validate` answers with the result or with a
      // Promise of it, and `Promise.resolve` is what settles both.
      files: ["src/shared/testing/standard-schema.ts"],
      rules: { "effect/noNewPromise": "off" },
    },
    {
      // Void's test env opens a request scope only inside the callback its
      // `run` is handed, so the Effect under test is run by hand there.
      files: ["src/shared/infrastructure/auth/session/current-session.test.ts"],
      rules: { "effect/noEffectRunInTests": "off" },
    },
    {
      // TestConsole hands its captured lines over as `unknown`.
      files: ["src/shared/testing/error-reports.ts"],
      rules: { "rules/prefer-non-unknown-decode": "off" },
    },
    {
      files: ["src/features/home/code-block.tsx"],
      rules: {
        "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: ["section"] }],
      },
    },
    {
      files: ["**/*.{test,spec}.{ts,tsx,js,jsx}"],
      rules: {
        "vitest/max-expects": ["error", { max: 1 }],
        "vitest/valid-title": [
          "error",
          {
            ignoreTypeOfDescribeName: true,
            mustMatch: {
              it: String.raw`^(?:should\s+.+\s+when\s+|[$%])`,
              test: String.raw`^(?:should\s+.+\s+when\s+|[$%])`,
            },
          },
        ],
      },
    },
  ],
});
