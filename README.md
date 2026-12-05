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

`src/` は FVSA（[Functional Vertical Slice Architecture](https://zenn.dev/imaimai17468/articles/c786a7991bc272)）の形で分けます。モジュールはまず使う機能のディレクトリに置き、2 つ目の機能が使うことになったときに、何を知っているかで `src/domain/`・`src/data/`・`src/shared/` のどれかへ移します。機能どうしは import し合わず、機能を組み合わせるのはページです。この向きは自作の lint（`tools/oxlint-plugins/arch-rules/`）が確かめます。

```
src/
├── pages/        # URL ごとのページ（Void Pages のファイルベースルーティング）。機能を組み合わせるだけ
│   ├── _components/  # ルートのレイアウト、ヘッダー、テーマ（ヘッダーは user-menu と theme-toggle を組み合わせる）
│   ├── (home)/       # features/home のページを再エクスポートする index.tsx
│   ├── login/        # index.tsx と、ログイン失敗を読む index.server.ts
│   └── profile/      # index.tsx と、features/profile のサーバーモジュールを呼ぶ index.server.ts
├── routes/       # API ルートと画像のルート（/api/avatars、SNS で共有したときのプレビュー画像を返す /og など）
├── middleware/   # すべてのリクエストに掛けるミドルウェア
├── features/     # 機能ごとの平らなディレクトリ。テストはモジュールの隣に置く
│   ├── home/          # トップページ
│   ├── login/         # ログインページとサインインの流れ
│   ├── profile/       # プロフィールのページとフォーム、保存、ユーザーとアバターの書き込み
│   ├── user-menu/     # ヘッダーのサインインリンクとユーザーメニュー
│   ├── site-metadata/ # サイトの名前と説明、それを載せる head のタグと /og のプレビュー画像
│   └── theme-toggle/  # テーマの切り替え
├── domain/       # データの形と、入出力をしないその規則（user の型とスキーマ）
├── data/         # どの機能にも属さない読み書き（サインイン中のユーザーの読み取り、user テーブルと R2 へのアクセス、アバターのキーと形式の検証）
├── shared/       # 業務を知らないもの
│   ├── ui/              # shadcn/ui の部品（直下）と、自分で書いた共通の部品（page-title/、user-avatar/）
│   ├── lib/             # 業務を知らない小さな処理（レスポンスヘッダー、クラス名の結合）
│   ├── infrastructure/  # 外部とのつなぎ（認証、リクエストの実行環境、エラーの報告）
│   └── testing/         # どこか 1 か所に属さないテスト用の道具
├── db/           # D1 のマイグレーション
├── auth.ts       # Void が受け持つ認証の設定
└── env.ts        # Worker が読む環境変数の宣言
```

`pages/`、`routes/`、`middleware/`、`auth.ts`、`env.ts` の場所は Void が決めています。

機能の中はディレクトリで分けず、ファイル名で役割を分けます。

- `*.server.ts`：サーバーだけで動くモジュール。認可とデータの読み書きを受け持つ
- `*.tsx`：画面の部品
- それ以外の `.ts`：部品とサーバーモジュールの両方が読むモジュール。ブラウザで動く Effect の処理もここに置く

`src/` の中で機能が import できるのは、その機能自身と `src/domain/`・`src/shared/` です。`src/data/` を読むのはサーバーモジュールで、部品とそれ以外の `.ts` は型だけを読みます。サーバーモジュールは同じ機能の部品を読みません。`src/shared/` は `src/domain/` と `src/data/` を import しません。テスト用の道具は、それを使うモジュールの隣の `testing/` に置きます。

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
- サーバー側の処理: [Effect](https://effect.website) v4（`src/data/` と機能の `*.server.ts` が受け持つ認可とデータアクセス）
- 言語: TypeScript 7.1（beta）。型を使う lint と型検査は [tsrs](https://github.com/oxc-project/tsrs) が受け持つ
- スタイル: Tailwind CSS v4、shadcn/ui
- 認証: Void が受け持つ Better Auth（Google OAuth。dev ビルドに限り、固定ユーザーでワンクリックログインできる）
- データベース: Cloudflare D1（`void/db` 経由の Drizzle ORM）
- ストレージ: Cloudflare R2
- ホスティング: Cloudflare Workers（[Void](https://void.cloud) でデプロイ）
- 検査とテスト: Vite+（oxlint・oxfmt）、Vitest（ファイルごとにブランチカバレッジ 100%）、Mootant（ミューテーションテスト）、fallow（使われていないコードの検出）、React Doctor
- パッケージマネージャー: Bun
