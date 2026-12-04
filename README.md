# My App

Void Pages で作った Web アプリのテンプレートです。Cloudflare Workers で動きます。

## はじめる

```bash
mise install    # Node / Bun などを mise.toml の版で入れる
bun run setup   # 依存、git hooks、生成ファイル、.env を用意する
bun run dev     # http://my-app.localhost:1355 で開く
```

`.env` には `scripts/setup/placeholders.dotenv` にある Google OAuth の仮の値が入ります。Google ログインを試す前に、本物の値に書き換えてください。`BETTER_AUTH_SECRET` は開発中は要りません（Void が開発用の固定値で署名します）。`bun run dev` は Worker と D1・R2 をローカルで動かすので、Cloudflare のアカウントは要りません。

## よく使うコマンド

| コマンド | すること |
| --- | --- |
| `bun run dev` | 開発サーバーを起動する |
| `bun run check` | format・lint・型を検査する（`bun run check:fix` で直す） |
| `bun run test` | テストを実行する |
| `bun run build` | デプロイと同じビルドを、デプロイせずに作る |
| `bunx shadcn@latest add <name>` | shadcn/ui の部品を足す |

## コードの置き場所

`src/` は [Feature-Sliced Design](https://feature-sliced.design) の層に分けています。下の層ほど業務を知らず、モジュールは自分より下の層からしか import しません。`entities`、`features`、`widgets` は業務のまとまりごとの「スライス」に分かれていて、同じ層のスライス同士も import しません。この 2 つは自作の lint（`arch-rules/slice-boundaries`）が確かめます。

```
src/
├── pages/       # URL ごとのページ（Void Pages のファイルベースルーティング）
├── routes/      # API ルート（/api/avatars など）
├── middleware/  # すべてのリクエストに掛けるミドルウェア
├── widgets/     # 業務の部品を組み合わせた大きな UI（header）
├── features/    # ユーザーの操作（sign-in、sign-out）
├── entities/    # 業務の対象物（user）
│   └── user/
│       ├── model/       # 型とスキーマ
│       ├── gateway/     # 認可と D1・R2 へのアクセス（サーバーだけで動く）
│       ├── components/  # 基本の UI（user-avatar）
│       └── lib/         # 補助のコード（アバターの検証）
├── shared/      # 業務を知らない土台
│   ├── ui/          # shadcn/ui の部品
│   ├── components/  # 自分で書いた汎用の部品
│   ├── gateway/     # gateway の実行の土台とエラーの記録
│   ├── lib/         # 外部とのつなぎ（認証のアダプタ、レスポンスヘッダーなど）
│   └── testing/     # 領域を持たないテスト用の道具
├── db/          # D1 のマイグレーション
├── auth.ts      # Void が受け持つ認証の設定
└── env.ts       # Worker が読む環境変数の宣言
```

`pages/`、`routes/`、`middleware/`、`auth.ts`、`env.ts` の場所は Void が決めています。

ページの中で `_` から始まるディレクトリ（`_components/` など）は URL にならず、そのディレクトリの下のページだけが使う部品を置きます。`src/pages/` 直下の `_components/` だけは別で、同じ直下にあるレイアウトと `_not-found.tsx` が使います。2 つ以上のページで使うものは、何を知っているかに合わせて下の層へ移します。テスト用の道具は、それを使うスライスの `testing/` に置きます。

どこに何を置くかの決まりは、[AGENTS.md](./AGENTS.md) の Rules と `.claude/hooks/guidance/data-fetching.md` の Layers にあります。

## 次に読むもの

| 知りたいこと | 読むもの |
| --- | --- |
| DB・認証・ストレージの設定 | [docs/DATABASE_SETUP.md](./docs/DATABASE_SETUP.md) |
| デプロイ、ロールバック、シークレット | [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) |
| 自分のプロジェクトとして使い始める | [docs/FORKING.md](./docs/FORKING.md) |
| AI エージェントで開発するときの決まり | [AGENTS.md](./AGENTS.md) と `.claude/` |

## 困ったとき

- `bun run dev` を起動していない間にページや API ルート（`src/pages/`・`src/routes/` のファイル）を足したり消したりしたときは、`bun run check` の前に `bun run generate-void` を実行してください。`.void/` にある URL の型を作り直します。
- portless を通さずに起動するときは `PORTLESS=0 bun run dev` を使います。`http://localhost:5173` で開きます。
- HTTPS で開くときは `bun run dev:https` を使います（443 番を使うので管理者権限が要ります）。HTTP と HTTPS を切り替える前に `bunx portless proxy stop` を実行してください。
- worktree では URL にブランチ名の末尾が付きます（ブランチ `fix-ui` なら `http://fix-ui.my-app.localhost:1355`）。
- mise を使わないときは、`package.json` の `engines.node` を満たす Node と、`mise.toml` の版の Bun を入れてください。

## 技術スタック

- フレームワーク: [Void](https://void.cloud) の Void Pages と `@void/react`（React 19）。データはページの loader が読み、フォームは `useForm` で action へ送る
- サーバー側の処理: [Effect](https://effect.website) v4（`gateway/` の認可とデータアクセス）
- 言語: TypeScript 7.1（beta）。型を使う lint と型検査は [tsrs](https://github.com/oxc-project/tsrs) が受け持つ
- スタイル: Tailwind CSS v4、shadcn/ui
- 認証: Void が受け持つ Better Auth（Google OAuth。dev ビルドに限り、固定ユーザーでワンクリックログインできる）
- データベース: Cloudflare D1（`void/db` 経由の Drizzle ORM）
- ストレージ: Cloudflare R2
- ホスティング: Cloudflare Workers（[Void](https://void.cloud) でデプロイ）
- 検査とテスト: Vite+（oxlint・oxfmt）、Vitest（ファイルごとにブランチカバレッジ 100%）、Mootant（ミューテーションテスト）、fallow（使われていないコードの検出）、React Doctor
- パッケージマネージャー: Bun
