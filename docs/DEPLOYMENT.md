# デプロイ・ロールバック・シークレット運用

Cloudflare **Workers** へのデプロイと、その後の切り戻し・秘密情報の更新手順。
デプロイは [Void](https://void.cloud) が受け持つ。Worker の名前と互換性の設定は
`void.config.ts` に書いてあり、D1 と R2 はコードの import から Void が推測する
（`void/db` を import すると `DB`、`void/storage` を import すると `STORAGE`）。
初回のデプロイがリソースを作り、その ID を `void.lock.json` に書く。

## デプロイ

```bash
bunx void connect      # チェックアウトごとに一度。デプロイ先（Cloudflare か Void のプラットフォーム）を選んでログインする
bun run deploy         # void deploy を実行する
```

`void connect` が選んだデプロイ先は `.void/project.json` に保存される。`void deploy`、
`void secret`、`void project logs` はデプロイ先をこのファイルから読む。`.void/` は
gitignore の対象なので、初回のデプロイをしたチェックアウトの外（別のマシン、CI、
新しい worktree）にはこのファイルが無い。そこでは先に `void connect` を実行する。
実行しないまま `void deploy` を非対話で実行すると、次のエラーで止まる。

```text
Found .void-wrangler.jsonc without a deployment destination. Run void deploy interactively to link the existing Worker, or use void deploy --platform cloudflare with Cloudflare credentials in CI.
```

初回のデプロイのあとにできる `void.lock.json` はコミットする。このファイルが引き継ぐのは
リソースの ID と Cloudflare のアカウントで、デプロイ先は引き継がない。

非対話のシェルや CI では、デプロイ先を引数か環境変数で渡す
（`node_modules/void/docs/reference/cli/auth.md`、`reference/cli/deploy.md`）。

| デプロイ先 | 渡し方 |
|---|---|
| Cloudflare | `CLOUDFLARE_API_TOKEN` と、トークンが複数のアカウントに届くときは `CLOUDFLARE_ACCOUNT_ID` を置いて `bunx void connect --platform cloudflare` を実行する。デプロイだけなら `bunx void deploy --platform cloudflare` でもよい。Worker とアカウントは `void.config.ts` と `void.lock.json` から決まる |
| Void のプラットフォーム | `VOID_TOKEN` と `VOID_API_URL` を置いて `bunx void connect "$VOID_API_URL" --no-login` を実行し、プロジェクトを `VOID_PROJECT` か `--project <slug>` で選ぶ |

### main への push で自動でデプロイする

`.github/workflows/deploy.yaml` は、main への push で CI が通ったあとに
`void deploy --platform cloudflare` を実行する。リポジトリに secret の
`CLOUDFLARE_API_TOKEN` が無いあいだは、デプロイせずに成功で終わる。有効にする手順は 2 つ。

1. 手元で `bun run deploy` を一度実行し、できた `void.lock.json` をコミットして main に入れる。
   初回のデプロイが D1 と R2 を作り、その ID をこのファイルに書く。CI で初回を実行すると
   ID がリポジトリに残らず、次のデプロイがリソースを作り直すので、ワークフローは
   `void.lock.json` が無いと失敗して止まる
2. デプロイが触る Workers Scripts、D1、R2 の書き込み権限を持つ API トークンを `cf` で作り、
   `gh secret set CLOUDFLARE_API_TOKEN` で登録する。トークンの値は作成時の応答に一度だけ出るので、
   そのまま `gh secret set` のプロンプトに貼る。トークンが複数のアカウントに届くときは
   `gh variable set CLOUDFLARE_ACCOUNT_ID --body <アカウント ID>` も登録する

   ```bash
   bunx cf auth login
   bunx cf user tokens permission-groups list   # Workers Scripts、D1、Workers R2 Storage の Write の ID を探す
   bunx cf user tokens create --name <トークンの名前> --policies '[{"effect":"allow","permission_groups":[{"id":"<ID>"},{"id":"<ID>"},{"id":"<ID>"}],"resources":{"com.cloudflare.api.account.<アカウント ID>":"*"}}]'
   gh secret set CLOUDFLARE_API_TOKEN
   ```

デプロイはマイグレーションをリモート D1 に当てるので、新しいデプロイは走っているデプロイを
止めずに待つ。承認してからデプロイしたいときは、GitHub の Environment に承認者を付け、
`deploy` ジョブに `environment:` を足す。

デプロイ先が決まっているフォークでは、`package.json` の `deploy` スクリプトに
`--platform cloudflare` か `--platform void` を書き足してよい。書き足しても
`void secret` と `void project logs` は `.void/project.json` を読むので、`void connect` は省けない。

デプロイ前に確認すること:

- `bun run check` と `bun run test` が通っている
- 本番の秘密情報が `void secret put` で登録してある（下記）。`void deploy` は
  `src/env.ts` が必須とする値がデプロイ先に無いと止まる
- Google OAuth のリダイレクト URI が本番オリジンを含んでいる

`src/db/migrations/` のマイグレーションは、デプロイのたびに Void がリモート D1 に適用する。
`void deploy` はその前にスキーマ（Void が生成する認証のテーブルを含む）とマイグレーションの
差を読み、新しいマイグレーションが要る状態なら `void db generate`（`bun run db:generate`）を
求めて止まる。Better Auth はリクエストのたびに `rateLimit` テーブルを読むので、このテーブルを
作るマイグレーションが当たっていない D1 では `/api/auth/` 以下がすべて 500 を返す。

Void に移る前のデプロイ方法で作った Worker・D1・R2 は引き継がない。Void は新しい
リソースを作り、古いリソースはアカウントに残る。消すときは `cf` で消す。

```bash
bunx cf workers delete <Worker の名前>
bunx cf d1 delete <データベースの ID>
bunx cf r2 buckets delete <バケットの名前>
```

R2 のバケットは、中のオブジェクトを消して空にしないと消せない。どれもアカウントに届くので、
モデルは実行しない。

## Custom Domain を付けてデプロイする

Cloudflare に直接デプロイする Worker に Custom Domain を付ける方法は 2 つある
（`node_modules/void/docs/reference/cli/domains.md`）。

- `void.config.ts` の `cloudflare` に `routes` を書き、`void deploy` で付ける。
  `void.config.ts` に書いた `routes` は、Void が `void.lock.json` に記録した `routes` を
  置き換える（`node_modules/void/docs/reference/config.md`）。`void domain add` で付けた
  あとに `routes` を書くときは、付けたホスト名も `routes` に書く

  ```ts
  cloudflare: {
    name: "my-project",
    routes: [{ custom_domain: true, pattern: "app.example.com" }],
  },
  ```

- デプロイ済みの Worker に `bunx void domain add app.example.com` で付ける。ルートは
  その場で Cloudflare に反映され、DNS と TLS は選んだアカウントのゾーンで Cloudflare が
  用意する。このとき Void は `void.config.ts` を書き換えず、ルートを `void.lock.json` に
  記録する（`node_modules/void/dist/` の `changeCloudflareDomain` と `persistCloudflareConfig`）
  ので、変わった `void.lock.json` はコミットする。サブドメインは 1 つずつ追加する

どちらもアカウントに届く操作なので、モデルは実行しない。

**Custom Domain を足した直後のデプロイは、DNS が反映される前の readiness 確認で失敗することがある。**
Worker に workers.dev の URL もプレビュー URL も無いとき、`void deploy` は Worker を上げたあと、
最初の Custom Domain の `/__void/ready` にリクエストを送って動作を確かめる。`routes` を書いて
`workers_dev` と `preview_urls` を書かなければ、Void は両方を無効として扱うので、この場合に当たる
（`node_modules/@void/deploy-cloudflare/dist/index.mjs`）。新しいホスト名が DNS でまだ引けない
うちは、この確認が失敗しやすい。`routes` を書いた初回のデプロイでは、次のメッセージで止まる
（`bootstrap-readiness-failed`）。

```text
deploy: the first Worker deployment did not pass /__void/ready.
Cloudflare requires this bootstrap to be non-versioned, so the new Worker is already active;
inspect its logs and `void project status` before retrying.
```

このとき Worker はもう有効で、Custom Domain も付いている。Cloudflare は最初のデプロイを
版に分けずにすぐ有効にするので、readiness 確認が失敗しても Worker は無効に戻らない。

2 回目からのデプロイ（初回の再実行と、`void domain add` のあとのデプロイを含む）は、新しい版を
有効にする前に readiness を確かめ、失敗すると前の版に戻す
（`node_modules/void/docs/integrations/cloudflare.md` の Readiness and rollback）。
readiness のリクエストは `void deploy` を実行したマシンから、そのマシンの名前解決で送られる。
そのため、デプロイするマシンから名前が引けないうちに実行すると失敗し、新しい版は有効にならない。
実行の前に、`/__void/ready` が次の 2 つの経路でどちらも 200 を返すことを確かめる。

1. 公開 DNS で名前が引けて、Cloudflare の IP に向けたリクエストが 200 になる。
   `--resolve` は名前解決を飛ばして指定の IP に送るので、ローカルのキャッシュに左右されない

   ```bash
   dig +short app.example.com @1.1.1.1
   dig +short app.example.com @8.8.8.8
   curl -sS -o /dev/null -w '%{http_code}\n' \
     --resolve app.example.com:443:<dig が返した IP> \
     https://app.example.com/__void/ready
   ```

2. デプロイするマシンの名前解決でも 200 になる

   ```bash
   curl -sS -o /dev/null -w '%{http_code}\n' https://app.example.com/__void/ready
   ```

1 が 200 で 2 が名前解決で失敗するときは、マシンが使うリゾルバのどこか（OS のキャッシュか、
ルーターやプロバイダの DNS サーバー）が、まだ引けなかったころの答えを否定キャッシュしている。
macOS の `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder` が消すのは OS の
キャッシュだけなので、それでも 2 が失敗するときはキャッシュが切れるのを待つ。

両方が 200 になったら `bun run deploy` を実行し、成功したら `void.lock.json` をコミットする。

## ログ

`void project logs` がデプロイ済み Worker のログを読む。

```bash
bunx void project logs --level error
```

Void のプラットフォームにデプロイしたときは `--range 12h` のように過去の範囲を
選べる（最大 `7d`）。Cloudflare に直接デプロイしたときは、`void.config.ts` の名前の
Worker を流し続けるだけで履歴は読めない。このコマンドはアカウントに届くので、
モデルは実行しない。ログからローカルで再現するまでの手順は
`.claude/skills/prod-logs/SKILL.md` にある。

【要確認】Void が Worker の Workers Logs（`observability`）を有効にするかは
確かめていない。有効なら、`cf` の `bunx cf observability tail`（流れてくるイベント）と
`bunx cf o11y telemetry query`（問い合わせ）か、プロジェクト MCP `cloudflare-observability` からも読める。

- Cursor: `.cursor/mcp.json`。初回は Cloudflare の OAuth。ツールは
  `query_worker_observability`、`observability_keys`、`observability_values`
- Claude Code: 同じ URL を `.mcp.json` に `type: http` で置いてある。初回は
  セッションでプロジェクト MCP を承認する

`bun run dev` では同じ `console.error` が開発サーバのターミナルに出る。クライアントへ
返す失敗メッセージは固定文のままで、スタックはログ側にだけ残る。

## ロールバック

```bash
bunx void project rollback             # 直前のデプロイへ戻す
bunx void project rollback <deployId>  # 指定したデプロイへ戻す
```

Cloudflare に直接デプロイしたときで、保存したデプロイ先と違う場合は
`--platform cloudflare` を付ける。【要確認】このリポジトリではまだ一度も実行していない。

**重要な限界**: ロールバックが戻すのは Worker のコードと設定だけで、**D1 の
スキーマは戻らない**。破壊的なマイグレーション（列の削除・型変更・NOT NULL
追加など）を含むデプロイを切り戻す場合は、コードを戻すだけでは不整合が残る。
そうしたマイグレーションは、

1. 先に後方互換な形（列追加のみ・NULL 許容）でデプロイし、
2. コードを切り替え、
3. 十分に安定してから旧列を削除する

という順序に分けること。切り戻しが必要になった時点で選択肢を残すのが目的。
Cloudflare に直接デプロイした D1 は、`void db restore --bookmark <b>` で
デプロイ前の時点へ戻せる（ブックマークはデプロイがマイグレーションの前に表示する）。

## 秘密の渡し方

`src/env.ts` は `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` を宣言している。
本番の値は名前だけを渡して登録し、値は伏せ字のプロンプトに入力する。

`BETTER_AUTH_SECRET` は登録しない。デプロイ先に無ければ `void deploy` が作り、
次のデプロイからはそれを使い続ける（`node_modules/void/docs/guide/auth.md`）。
`void secret put` は `src/env.ts` が宣言していない名前を
`secret: <名前> is not declared in env.ts.` で断るので、この名前は渡せない。

```bash
bunx void secret put GOOGLE_CLIENT_ID
bunx void secret put GOOGLE_CLIENT_SECRET
bunx void secret list   # 登録済みの名前だけを表示する。値は表示しない
```

**値をコマンドラインに書かないこと。** `void secret put NAME=値` の形は、既定の
シェルでは実値がヒストリファイルに残る。秘密は一時的にもファイルへ書かない。

`void deploy` はローカルの `.env` の値をアップロードせず、ビルドは `.env` の `VITE_*` を使わない（`node_modules/void/docs/guide/env-vars.md`）。ただし `bun run deploy` は Bun を通すので、`.env` の値はデプロイのプロセスの環境変数に入る。Void はビルド時の `VITE_*` をその環境変数から読むので、開発だけで使う `VITE_*` は `.env` に置かないこと。この経路で値がビルドに入るかは確かめていない【要確認】。

## シークレットのローテーション

`src/env.ts` が宣言している値は、`void secret put <名前>` で新しい値を登録して替える。

対象になる秘密情報:

| 名前 | 発行元 | ローテーション時の注意 |
|---|---|---|
| `BETTER_AUTH_SECRET` | Void（初回のデプロイで作る） | 替えると既存のセッションが全て無効になる（全員が再ログインする）。`void secret put` では替えられないので、下の「`BETTER_AUTH_SECRET` を替える」の手順による |
| `GOOGLE_CLIENT_SECRET` | Google Cloud Console | 先に新しいシークレットを発行し、登録後に旧シークレットを失効させる |

`src/auth.ts` は Void の `defaults` を広げ、`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
を `defineAuth` が渡す `env` から読んで認証設定へ渡している。秘密鍵は
`defaults.secret` に入っていて、Void が Worker の環境の `BETTER_AUTH_SECRET` から作る。
dev ビルドでは値が無ければ開発用の固定値を使い、本番では
`auth: Missing Better Auth secret. Set BETTER_AUTH_SECRET.` を投げる
（`node_modules/void/dist/` の `resolveSecret`）。`defaults` には秘密鍵のほかに D1 の
アダプタ（`database`）、`baseURL`、`trustedOrigins` も入っていて、`defineAuth` に渡した
関数の返り値が、メール・パスワード認証の `password` を補うほかはそのまま better-auth の
設定になる。`...defaults` を外すと認証が D1 を
使わなくなるので外さないこと。

`void.config.ts` の `worker.compatibility_date` は**Void が同梱する `workerd` が対応する
日付以下**に固定する。今日の日付に更新しない。`workerd` は `void` の依存として
入るので、`void` を上げるときに一緒に上がる。上限は日付を設定して `bun run dev` を
走らせ、対応日付を名指しするエラーを読んで確かめる。

`GOOGLE_CLIENT_ID` か `GOOGLE_CLIENT_SECRET` がデプロイ先に無いと、`void deploy` は
`src/env.ts` が必須とする値が無いとして止まる。登録した値は Worker の起動時にも Void が
`src/env.ts` に照らして検証する（`node_modules/void/docs/guide/env-vars.md`）。

新しい値は登録した時点で Worker に反映される【要確認】。手順は「新しい値を登録
→ 動作確認 → 発行元で旧い値を失効」の順にする。逆順にすると失効から
反映までの間に認証が落ちる。

ローカル開発用の値はルートの `.env`（gitignore 済み・エージェントからの読み取りも
拒否設定）に置く。本番の値をローカルに置く運用にはしない。

### `BETTER_AUTH_SECRET` を替える

Void の文書には、この値を替える手順が無い（`node_modules/void/docs/` の
`reference/cli/secrets.md`、`guide/auth.md`、`integrations/cloudflare.md` を読んだ）。
文書にあるコマンドと振る舞いだけを組み合わせると、消してからデプロイし直す手順になる。
本番はユーザーが実行する。

```bash
bunx void secret delete BETTER_AUTH_SECRET
bun run deploy
bunx void secret list   # BETTER_AUTH_SECRET の名前が載っていることを確かめる
```

- `void secret delete` は名前を `src/env.ts` に照らさないので、この名前でも断られない。
  照らすのは `put` と `sync` だけで（`node_modules/void/dist/secret-*.mjs`）、
  `put` が断る理由は上の「秘密の渡し方」にある
- `void deploy` はデプロイ先に `BETTER_AUTH_SECRET` が無いと新しい値を作る
  （`guide/auth.md`）。Cloudflare に直接デプロイするときは、32 バイトの乱数を
  Worker の秘密として登録してから Worker を上げる（`node_modules/void/dist/deploy-*.mjs` の
  `ensureCloudflareAuthSecret`）

**消してから新しい値が入るまで、Worker が答えるリクエストはページも含めて全て失敗する。** Cloudflare に直接デプロイしたとき、
`void secret delete` は Void が同梱する `cf` CLI の `cf workers secrets delete` を実行する
（`node_modules/void/dist/cli/cloudflare-operation-process.mjs`）。そのコマンドの説明は、
秘密を外した新しい版の Worker を作ると書いている（`node_modules/cf/dist/workers-*.mjs`）。
同じ操作をする wrangler の `secret delete` について、Cloudflare の文書は新しい版をすぐに
出すと書いている（[wrangler secret](https://developers.cloudflare.com/workers/wrangler/commands/workers/)）
ので、消した時点から動いている Worker は秘密鍵を持たないと推定する。Void の認証
ミドルウェアはリクエストのたびに秘密鍵を読むので、その間 Worker が答えるリクエストは
`auth: Missing Better Auth secret. Set BETTER_AUTH_SECRET.` で失敗する。新しい値を
登録する段はデプロイのビルドより後にあるので、この間は少なくともビルドにかかる時間だけ
続く。利用の少ない時間帯に、消したらすぐ `bun run deploy` を実行する。
Void のプラットフォームにデプロイしたときに、消した時点で動いている Worker から値が
消えるか、次のデプロイが値を作り直すかは、プラットフォーム側のコードなので確かめていない【要確認】。

デプロイが値を作る段で止まると、Worker は秘密鍵の無い版のまま残るので、
`bun run deploy` をもう一度実行する。値を登録するコマンドが失敗したときの Void のメッセージは
`void secret put BETTER_AUTH_SECRET` を勧めるが、この名前は `src/env.ts` に無いので断られる。

**既存のセッションは全て使えなくなる。** セッションの cookie は、D1 の `session` 行の
トークンにそのときの秘密鍵で付けた署名を持つ。Better Auth は今の秘密鍵だけで署名を
確かめる（`node_modules/better-auth/dist/api/routes/session.mjs` の `getSignedCookie`）ので、
替える前に発行した cookie は全て通らず、利用者は全員サインアウトした状態になり、
もう一度ログインする。D1 の `session` 行は期限まで残るが、署名の通る cookie が無いので
使われない。

`BETTER_AUTH_SECRET` を `src/env.ts` に宣言すれば `void secret put` の検証は通るが、
Void の文書はその使い方を書いていないので、この手順には入れていない。Void が同梱する
`cf` CLI の `cf workers secrets update` は値を一度で差し替えるので上の停止も起きないと推定するが、
Void が管理する Worker にそれを直接使ってよいかを Void の文書は書いていないので、
これも入れていない。
