# このテンプレートを新規プロジェクトに使う

clone した直後に置き換えるべき値と、残す/捨てるファイルの判断。

## 1. プロジェクト識別子を置き換える

初期状態では2箇所のプレースホルダが**互いに不一致**なので、新しい名前で揃える。

| 場所 | 初期値 | 置き換える値 |
|---|---|---|
| `package.json` の `name` | `my-app` | プロジェクト名。`bun run rename-project <名前>` で置き換える。このコマンドは `package.json` と `bun.lock` の名前、Effect のサービスキーの先頭、portless が dev URL のホスト名にする `my-app.localhost` の表記をまとめて書き換える。サービスキーは `package.json` の名前で始まることを型チェックが確かめるので、名前だけを手で変えると `bun run check` が落ちる |
| `void.config.ts` の `cloudflare.name` | `my-project` | Worker の名前（デプロイ先の Worker と `void project logs` が読む Worker を決める） |
| `LICENSE` の著作権表記 | テンプレート作者名 | 自分または自組織 |
| `README.md` の見出しと説明 | テンプレートの説明 | プロジェクトの説明 |

Worker の名前は `bunx cf workers list` などで自分のリソースを見分ける手がかりになるので、
プロジェクト名にする。

## 2. Cloudflare リソースを用意する

D1 と R2 は Void がコードの import から推測し、`bun run dev` は Cloudflare の
アカウント無しにそれらをローカルで動かす。本番の D1 / R2 / Worker は最初の
`bun run deploy` が作る。その前に `bunx void connect` でデプロイ先（Cloudflare か
Void のプラットフォーム）を選ぶ。選んだデプロイ先は gitignore された `.void/project.json`
に入るので、別のマシンや CI でも同じ手順が要る。手順は
[DATABASE_SETUP.md](./DATABASE_SETUP.md)、デプロイ後の運用は
[DEPLOYMENT.md](./DEPLOYMENT.md) を参照。

main への push で自動でデプロイするワークフローは入っていて、初回のデプロイのあとに
GitHub に `CLOUDFLARE_API_TOKEN` を登録すると動き出す。手順は
[DEPLOYMENT.md の「main への push で自動でデプロイする」](./DEPLOYMENT.md#main-への-push-で自動でデプロイする)。

Better Auth はリクエストの origin を base URL にするので、環境ごとの設定は無い。

## 3. 残すもの / 捨てるもの

このリポジトリはアプリ本体より**エージェント運用層のほうが大きい**。どちらの
性質かで扱いを分ける。個別に覚えるものではなく、判定は下の一行で足りる。

**再利用する（そのまま持っていく）**: 規約とゲートを成立させているもの全部。
規約そのもの（`AGENTS.md`, `CLAUDE.md`, `.claude/`）、それを機械的に強制する側
（`.vite-hooks/`, `vite.config.ts`, oxlint の設定をまとめた `config/oxlint/`,
`.fallowrc.jsonc`, `vitest.config.mts`, `tools/oxlint-plugins/`, `scripts/` のゲートスクリプト）。
規約は文書だけに書かれているわけではないので、強制側を置いていくと規約が黙って
効かなくなる。

個別に注意が要るのは 1 つだけ:

- `.claude/settings.json`（権限境界）。プロジェクト固有のコマンドを
  足す場合は `allow` の広さが境界の一部であることに注意

**このテンプレート固有の履歴（整理してよい）**: 実行日時点の記録として書かれた
もの。skill が日付名で書き出したレポート（`docs/` 配下に skill ごとのディレクトリ
ができる）。フォーク先には関係しない。

このテンプレートは意思決定記録を別立てで持たない。ある判断が「なぜ今こうなって
いるか」は、規約そのもの（AGENTS.md / `.claude/hooks/guidance/`）と `git log` にある。

## 4. 削除するアプリ機能

プロフィール機能は、認証・DB・R2 を通した参照実装であって要件ではない。不要なら
次を削除する。

- `src/pages/profile/`・`src/features/profile/` と `src/routes/api/avatars.ts`
- `src/data/user/avatar/`

認証を残すあいだは、次を残す。`src/middleware/02.current-user.ts` はサインイン中の
ユーザーを `read.ts` から読み、ヘッダーとユーザーメニュー（`src/features/user-menu/`）は
そのユーザーの型を `src/domain/user.ts` から読む。

- `src/data/user/` の `read.ts` と、それが import する `persistence.ts`・
  `avatar-url.ts`・`https-url.ts`
- `src/domain/user.ts`

削除したら、ヘッダーのユーザーメニューにある `/profile` へのリンク
（`src/features/user-menu/user-menu.tsx`）と、
`scripts/smoke/smoke.expected.ts` の `/profile` と `/api/avatars` の行も消す。
`read.ts` に残った使われないエクスポートは `bun run dead-code` が報告するので、
それも消す。認証自体を外す場合は `/remove-db` スキルの手順を確認する。

新しい機能を追加するときのディレクトリ判断は AGENTS.md の `Rules` 節
と `.claude/hooks/guidance/react.md` に従う。
