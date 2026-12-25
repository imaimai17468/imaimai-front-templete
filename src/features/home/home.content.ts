export const SETUP = `git clone https://github.com/imaimai17468/imaimai-front-templete.git
cd imaimai-front-templete
mise install                 # Node / Bun / actionlint / shellcheck を mise.toml の版で用意
bun run setup                # 依存・git hooks・生成ファイル・.env をまとめて用意
bun run dev`;

export interface Spec {
  readonly heading: string;
  readonly rows: readonly { readonly term: string; readonly detail: string }[];
}

export const SPECS: readonly Spec[] = [
  {
    heading: "同梱されているもの",
    rows: [
      {
        detail:
          "Void が配線する Better Auth と Google OAuth。`/login` でサインインし、`/profile` の loader がサインインしていない訪問を `/login` へリダイレクトする",
        term: "認証",
      },
      {
        detail:
          "Cloudflare D1 と Drizzle ORM。認証のテーブルは Void が生成するスキーマから `@auth-schema` で読む",
        term: "データ",
      },
      {
        detail: "Cloudflare R2。プロフィール画像のアップロードが動く",
        term: "ファイル",
      },
      {
        detail:
          "Cloudflare Workers。Void がコードの import から D1 と R2 を推測し、`bun run dev` ではローカルに、`bun run deploy` では Cloudflare に Worker と一緒に立てる",
        term: "実行環境",
      },
      {
        detail:
          "Void Pages と `@void/react`（React 19）。`src/pages/` のファイルが URL になり、ページは `src/features/` の機能を組み立てる",
        term: "ページ",
      },
      {
        detail:
          "ページの `index.server.ts` が loader と action を持つ。loader の返り値がコンポーネントの props になり、フォームは action へ送られ、書き込みのあと Void が loader を走らせ直す",
        term: "データ取得",
      },
      {
        detail:
          "`src/features/<feature>/` は機能ごとの平らなディレクトリで、サーバーだけで動く `*.server.ts` と、コンポーネントの `.tsx` と、その両方から読む素の `.ts` を並べる。データの形と規則は `src/domain`、どの機能のものでもない読み書きは `src/data`、ドメインを知らない部品は `src/shared` の ui・lib・infrastructure に置く",
        term: "コードの置き場",
      },
      {
        detail:
          "shadcn/ui（new-york）と Tailwind CSS v4。`bunx shadcn@latest add [component-name]` で足す",
        term: "UI",
      },
      {
        detail:
          "TypeScript 7.1（beta）。型を使う lint と型検査は、oxlint が起動する Rust 実装の tsrs が受け持つ",
        term: "言語",
      },
      { detail: "Vitest と Testing Library", term: "テスト" },
      {
        detail: "Bun。バージョンは `mise.toml` が固定する",
        term: "パッケージ",
      },
    ],
  },
  {
    heading: "自動で走る検査",
    rows: [
      {
        detail:
          "staged なファイルに `oxlint --type-aware` と `oxfmt --check`（`vp staged`）",
        term: "コミット前",
      },
      {
        detail: "`bun run check`（Vite+ の git フック）",
        term: "push 前",
      },
      {
        detail:
          "純関数のモジュールは分岐 100% を `vitest.config.mts` がファイルごとに強制する",
        term: "テスト",
      },
      {
        detail:
          "ブラウザで動くページ、コンポーネント、機能の素の `.ts` は、機能の `*.server.ts` と `src/data` から値を import できない。機能の `*.server.ts` と `src/data` はコンポーネントとページを、`src/domain` は `src/data` とコンポーネントと `src/shared` の lib・infrastructure を import できない。どれも `tools/oxlint-plugins` の layer-boundaries が落とす",
        term: "層の向き",
      },
      {
        detail:
          "`src/` の中で機能を import できるのは、その機能自身のモジュールと `src/pages`・`src/routes`・`src/middleware` だけ。別の機能や `src/domain`・`src/data`・`src/shared` から機能を import すると feature-boundaries が落とす",
        term: "機能の境界",
      },
      {
        detail: "fallow が未使用の依存とエクスポートとファイルを検出する",
        term: "未使用",
      },
      {
        detail:
          "fallow が CI でコードの複製を検出する。関数単位の near-miss も含み、リネームした写しに届く",
        term: "重複",
      },
      {
        detail: "oxlint-plugin-react-doctor が React 向けの追加ルールを掛ける",
        term: "React",
      },
    ],
  },
  {
    heading: "エージェントで開発する",
    rows: [
      {
        detail:
          "規約の本体。毎セッション読み込まれる（`CLAUDE.md` はこれを読み込むだけ）",
        term: "`AGENTS.md`",
      },
      {
        detail:
          "規約の分冊。対象のファイルやコマンドに触れたとき、フックがそのファイルを読むよう指示する",
        term: "`.claude/hooks/guidance/`",
      },
      {
        detail:
          "名前のついた作業の手順。チケット粒度の作業は ticket-work が持つ",
        term: "`.claude/skills/`",
      },
      {
        detail:
          "規約を機械的に強制する側。SessionStart で依存の欠落を報告し、Bash 実行前にガードを掛け、Stop で品質ゲートを回す",
        term: "`.claude/hooks/`",
      },
    ],
  },
];

interface ReferenceLink {
  readonly name: string;
  readonly href: string;
}

export const LINKS: readonly ReferenceLink[] = [
  { href: "https://void.cloud", name: "Void" },
  {
    href: "https://void.cloud/guide/pages-routing/overview",
    name: "Void Pages",
  },
  { href: "https://tailwindcss.com/docs", name: "Tailwind CSS" },
  { href: "https://ui.shadcn.com/", name: "shadcn/ui" },
  { href: "https://www.better-auth.com/", name: "Better Auth" },
  { href: "https://developers.cloudflare.com/d1/", name: "Cloudflare D1" },
  { href: "https://developers.cloudflare.com/r2/", name: "Cloudflare R2" },
  {
    href: "https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/",
    name: "TypeScript 7",
  },
  { href: "https://oxc.rs/docs/guide/usage/linter", name: "oxlint" },
  { href: "https://oxc.rs/docs/guide/usage/formatter", name: "oxfmt" },
  { href: "https://github.com/millionco/react-doctor", name: "react-doctor" },
  { href: "https://docs.fallow.tools/", name: "fallow" },
  { href: "https://vitest.dev/", name: "Vitest" },
  { href: "https://mise.jdx.dev/", name: "mise" },
];
