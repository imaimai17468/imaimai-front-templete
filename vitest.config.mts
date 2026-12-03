import path from "node:path";
import react from "@vitejs/plugin-react";
import { defaultExclude, defineConfig } from "vite-plus";

const COVERED_ROOTS = "{src,scripts,tools}";

// The script directories outside the roots take patterns of their own:
// inside the brace, the glob vitest expands for coverage.include took about
// 30 times longer on this tree.
export const coverageInclude = [
  `${COVERED_ROOTS}/**/*.ts`,
  "tools/**/*.js",
  ".claude/skills/dispatch-run/scripts/**/*.ts",
  ".claude/hooks/pre-bash-guard/**/*.ts",
  ".github/scripts/**/*.ts",
];

// The web-security-audit skill ships its validators with `node:test` suites,
// which vitest collects and then fails as holding no test. Run them with
// `node --test .claude/skills/web-security-audit/scripts/*.test.cjs`.
const nodeTestSkillExclude = ".claude/skills/web-security-audit/**";

// coverage の gate から外れる条件はファイル名。コマンドとして実行される
// ファイルは `*.entry.ts` と名付ければ、この配列を編集せずに外れる。パスで
// 並ぶものは、ファイル名をこの規約の外が決めていて、改名するとその外側まで
// 書き換わる。
export const coverageExclude = [
  "src/**/*.gen.ts",
  // include の `*.ts` は picomatch の contains モードで照合されるので `.tsx`
  // にも当たる。コンポーネントはこの行で外れる。
  "src/**/*.tsx",
  "src/test/**",
  "src/**/testing/**",
  `${COVERED_ROOTS}/**/*.entry.ts`,
  ".github/scripts/**/*.entry.ts",
  ".claude/hooks/pre-bash-guard/**/*.entry.ts",
  // `.claude/settings.json` の allow ルール `Bash(bun .claude/skills/dispatch-run/scripts/orchestrate.ts *)`
  // がこのパスを名指すので、改名はその設定ファイルの編集になる。
  ".claude/skills/dispatch-run/scripts/orchestrate.ts",
  // Void が名前で読む入口。リクエストと gateway をつなぐだけで、判断は
  // gateway の関数が持つ。Void が渡す CloudContext はテストから型変換なしに
  // 作れないので、bun run smoke が dev サーバーに対して各ルートを確かめる。
  "src/pages/**/*.server.ts",
  "src/middleware/**",
  "src/routes/**",
  // Worker の秘密情報の宣言。void env check と env を組み立てる runtime が読む。
  "src/env.ts",
];

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "void/db": "void/_db",
      "cloudflare:workers": path.resolve(
        import.meta.dirname,
        "src/test/cloudflare-workers-stub.ts"
      ),
    },
  },
  plugins: [react()],
  test: {
    environment: "jsdom",
    isolate: false,
    // Restores every spy before each test, which is what a per-file
    // `afterEach(() => vi.restoreAllMocks())` did in the two suites that had
    // one, and now covers the suites that did not. It does not reach timers or
    // the DOM: `src/pages/profile/_components/render.tsx` and `tooltip.test.tsx` register their own
    // teardown per call, which holds whichever way `isolate` is set.
    restoreMocks: true,
    // `isolate: false` shares a worker between files, so an `import.meta.env`
    // stub a test leaves behind reaches the files that run after it.
    unstubEnvs: true,
    // `src/shared/ui/` is shadcn CLI output, so a test there reaches
    // Radix's behaviour and `cn`, which `src/lib/utils.test.ts` covers.
    exclude: [
      ...defaultExclude,
      ".claude/worktrees/**",
      nodeTestSkillExclude,
      "src/shared/ui/**",
    ],
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: {
        perFile: true,
        branches: 100,
      },
    },
  },
});
