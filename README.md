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

`src/` では、モジュールを使う場所の近くに置きます。1 つのページだけが使うものはそのページの下に置きます。ページの外に置くものは、何を知っているかで 3 つに分けます。データの形と、入出力をしないその規則は `src/entities/`、どのページにも属さない gateway は `src/gateway/`、業務を知らないものは `src/shared/` です。`pages/`・`routes/`・`middleware/` の外のモジュールは、この 3 つのディレクトリを import しません。`shared/` は `entities/` と `gateway/` を import しません。この 2 つは自作の lint（`arch-rules/no-route-root-imports` と `arch-rules/shared-imports-no-domain`）が確かめます。

```
src/
├── pages/       # URL ごとのページ（Void Pages のファイルベースルーティング）
│   ├── _components/   # レイアウト、ヘッダー、テーマ（ルートのレイアウトだけが使う）
│   ├── login/
│   │   ├── _components/   # ログインページとサインインのボタン
│   │   └── _lib/          # サインインの流れ（Effect を使う処理）
│   └── profile/
│       ├── _components/   # プロフィールのページとフォーム
│       ├── _entities/     # アバターの大きさの上限
│       └── _gateway/      # ページに渡す値、フォームの保存、ユーザーとアバターの書き込み
├── routes/      # API ルート（/api/avatars など）
├── middleware/  # すべてのリクエストに掛けるミドルウェア
├── entities/    # データの形と、入出力をしないその規則（user の型とスキーマ）
├── gateway/     # どのページにも属さない読み書き
│   ├── user/        # サインイン中のユーザーの読み取り、user テーブルと R2 へのアクセス、アバターのキーと形式の検証
│   └── runtime.ts   # gateway を動かす土台
├── shared/      # 業務を知らないもの
│   ├── components/  # 自分で書いた部品（page-title、user-avatar）
│   ├── ui/          # shadcn/ui の部品
│   ├── lib/         # 外部とのつなぎ（認証のクライアント、レスポンスヘッダーなど）
│   └── testing/     # どこか 1 か所に属さないテスト用の道具
├── db/          # D1 のマイグレーション
├── auth.ts      # Void が受け持つ認証の設定
└── env.ts       # Worker が読む環境変数の宣言
```

`pages/`、`routes/`、`middleware/`、`auth.ts`、`env.ts` の場所は Void が決めています。

ページの中で `_` から始まるディレクトリは URL にならず、そのページだけが使うものを置きます。中は役割で分けます。

- `_components/`：画面の部品
- `_gateway/`：認可とデータの読み書き
- `_entities/`：型とスキーマと、入出力をしないその規則
- `_lib/`：Effect を使う処理

`src/pages/` 直下の `_components/` だけは別で、同じ直下にあるレイアウトと `_not-found.tsx` が使います。2 つ目のページで使うことになったものは、何を知っているかに合わせて `entities/`・`gateway/`・`shared/` のどれかへ移します。テスト用の道具は、それを使うモジュールの隣の `testing/` に置きます。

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
