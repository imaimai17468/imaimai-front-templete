export const SETUP = `git clone https://github.com/imaimai17468/imaimai-front-templete.git
cd imaimai-front-templete
mise install                 # Node / Bun / actionlint / shellcheck を mise.toml の版で用意
bun run setup                # 依存・git hooks・生成ファイル・.env をまとめて用意
bun run dev`;

interface Spec {
  readonly heading: string;
  readonly rows: readonly { readonly term: string; readonly detail: string }[];
}

export const SPECS: readonly Spec[] = [
  {
    heading: "同梱されているもの",
    rows: [
      {
        detail:
          "Better Auth と Google OAuth。/login でサインインし、_authed の beforeLoad が配下のページから未認証を弾く",
        term: "認証",
      },
      { detail: "Cloudflare D1 と Drizzle ORM", term: "データ" },
      {
        detail:
          "TanStack Query。loader が queryClient.query でキャッシュを満たし、コンポーネントは useSuspenseQuery で読む",
        term: "データ取得",
      },
      {
        detail: "Cloudflare R2。プロフィール画像のアップロードが動く",
        term: "ファイル",
      },
      {
        detail:
          "shadcn/ui（new-york）と Tailwind CSS v4。bunx shadcn@latest add [component-name] で足す",
        term: "UI",
      },
      {
        detail:
          "TypeScript 7.1（beta）。型を使う lint と型検査は、oxlint が起動する Rust 実装の tsrs が受け持つ",
        term: "言語",
      },
      { detail: "Vitest と Testing Library", term: "テスト" },
      {
        detail:
          "Cloudflare Workers。Void がコードの import から D1 と R2 を推測し、bun run dev ではローカルに、bun run deploy では Cloudflare に Worker と一緒に立てる",
        term: "実行環境",
      },
      { detail: "Bun。バージョンは mise.toml が固定する", term: "パッケージ" },
    ],
  },
  {
    heading: "自動で走る検査",
    rows: [
      {
        detail:
          "ルートとコンポーネント → gateway → entities。逆向きの import と、ルートを跨ぐ -components/ の参照は tools/oxlint-plugins が落とす",
        term: "層の契約",
      },
      {
        detail:
          "staged なファイルに oxlint --type-aware と oxfmt --check（lefthook）",
        term: "コミット前",
      },
      {
        detail: "bun run check と bun run typecheck（lefthook）",
        term: "push 前",
      },
      {
        detail:
          "純関数のモジュールは分岐 100% を vitest.config.mts が per-file で強制する",
        term: "テスト",
      },
      {
        detail: "fallow が未使用の依存とエクスポートとファイルを検出する",
        term: "未使用",
      },
      {
        detail:
          "fallow が pre-push と CI でコードの複製を検出する。関数単位の near-miss も含み、リネームした写しに届く",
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
          "規約の本体。毎セッション読み込まれる（CLAUDE.md はこれを読み込むだけ）",
        term: "AGENTS.md",
      },
      {
        detail:
          "規約の分冊。対象のファイルやコマンドに触れたとき、フックがそのファイルを読むよう指示する",
        term: ".claude/hooks/guidance/",
      },
      {
        detail:
          "名前のついた作業の手順。チケット粒度の作業は ticket-work が持つ",
        term: ".claude/skills/",
      },
      {
        detail:
          "規約を機械的に強制する側。SessionStart で依存の欠落を報告し、Bash 実行前にガードを掛け、Stop で品質ゲートを回す",
        term: ".claude/hooks/",
      },
    ],
  },
];

interface ReferenceLink {
  readonly name: string;
  readonly href: string;
}

export const LINKS: readonly ReferenceLink[] = [
  { href: "https://tanstack.com/start/", name: "TanStack Start" },
  { href: "https://tanstack.com/router/", name: "TanStack Router" },
  { href: "https://tailwindcss.com/docs", name: "Tailwind CSS" },
  { href: "https://ui.shadcn.com/", name: "shadcn/ui" },
  { href: "https://www.better-auth.com/", name: "Better Auth" },
  { href: "https://developers.cloudflare.com/d1/", name: "Cloudflare D1" },
  { href: "https://developers.cloudflare.com/r2/", name: "Cloudflare R2" },
  { href: "https://void.cloud", name: "Void" },
  {
    href: "https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/",
    name: "TypeScript 7",
  },
  { href: "https://oxc.rs/docs/guide/usage/linter", name: "oxlint" },
  { href: "https://oxc.rs/docs/guide/usage/formatter", name: "oxfmt" },
  { href: "https://github.com/millionco/react-doctor", name: "react-doctor" },
  { href: "https://github.com/evilmartians/lefthook", name: "lefthook" },
  { href: "https://docs.fallow.tools/", name: "fallow" },
  { href: "https://vitest.dev/", name: "Vitest" },
  { href: "https://mise.jdx.dev/", name: "mise" },
];
