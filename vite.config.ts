import tailwindcss from "@tailwindcss/vite";
import { voidReact } from "@void/react/plugin";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import lint from "./config/oxlint/project.ts";

// `bun run smoke` names a directory of its own here, so its local D1 and R2
// start empty and the rate-limit rows it writes never reach `bun run dev`.
const { SMOKE_STATE_DIR } = process.env;

export default defineConfig({
  lint,
  fmt: {
    tabWidth: 2,
    useTabs: false,
    semi: true,
    singleQuote: false,
    trailingComma: "es5",
    printWidth: 80,
    sortImports: { newlinesBetween: false },
    sortTailwindcss: {
      stylesheet: "./src/styles.css",
      functions: ["cn", "cva"],
    },
    ignorePatterns: [
      "node_modules",
      ".next",
      ".output",
      "dist",
      "build",
      ".void",
      ".cloudflare",
      // `void db generate` writes these, and rewrites them on the next run.
      "src/db/migrations",
      // The web-security-audit skill keeps its JSON schema and validators in
      // their own formatting rather than this project's.
      ".claude/skills/web-security-audit",
      "*.md",
    ],
  },
  // Check-only: a fix applied at commit time would make the committed bytes
  // differ from the diff that was reviewed. Each tool skips a path its own
  // ignore patterns name, and the flag keeps a commit whose staged paths are
  // all ignored from failing on an empty file list.
  staged: {
    "*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}":
      "vp lint --no-error-on-unmatched-pattern",
    "*.{js,mjs,cjs,ts,mts,cts,jsx,tsx,json,jsonc,yml,yaml,toml,css}":
      "vp fmt --check --no-error-on-unmatched-pattern",
  },
  resolve: {
    tsconfigPaths: true,
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            // React and Effect reach every page through the root layout, so
            // each gets a chunk of its own: left in the entry they put it past
            // Vite's 500 kB chunkSizeWarningLimit, and a chunk no application edit
            // touches stays cached across deploys.
            codeSplitting: {
              groups: [
                {
                  name: "react",
                  test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/u,
                },
                { name: "effect", test: /node_modules[\\/]effect[\\/]/u },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    voidPlugin(
      SMOKE_STATE_DIR === undefined ? {} : { persistTo: SMOKE_STATE_DIR }
    ),
    voidReact(),
    tailwindcss(),
  ],
});
