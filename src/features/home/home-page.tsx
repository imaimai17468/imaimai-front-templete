import { PageTitle } from "@/shared/ui/page-title/page-title";
import { CodeBlock } from "./code-block.tsx";
import {
  DISCLOSURE_SUMMARY_CLASS,
  DisclosureChevron,
} from "./disclosure-chevron.tsx";
import { ExternalLink } from "./external-link.tsx";
import { LINKS, SETUP, SPECS } from "./home.content.ts";
import { InlineCodeText } from "./inline-code-text.tsx";
import { Section } from "./section.tsx";
import { SpecList } from "./spec-list.tsx";

export const HomePage = () => (
  <div className="flex flex-col gap-12 pb-16">
    <section className="flex flex-col gap-3">
      <PageTitle>
        Void Pages を Cloudflare Workers で動かすフルスタックテンプレート
      </PageTitle>
      <p className="max-w-prose text-muted-foreground">
        認証とデータベースとストレージは配線済みで、規約は文書だけでなく lint
        プラグインと git hook にも置いてある。
      </p>
      <ExternalLink href="https://github.com/imaimai17468/imaimai-front-templete">
        GitHub
      </ExternalLink>
    </section>

    <Section heading="セットアップ">
      <CodeBlock label="セットアップコマンド" code={SETUP} />
      <p className="max-w-prose text-sm text-muted-foreground">
        <InlineCodeText copy="`http://my-app.localhost:1355` で開ける（portless が名前付きの URL を割り当てる）。`src/features/home/home-page.tsx` を編集すると開発を始められる。" />
      </p>
      <details className="group max-w-prose text-sm text-muted-foreground">
        <summary className={DISCLOSURE_SUMMARY_CLASS}>
          mise を使わない場合
          <DisclosureChevron />
        </summary>
        <p>
          <InlineCodeText copy="`package.json` の engines.node を満たす Node と、`mise.toml` が指定する版の Bun を手動で用意する。rc を読まないシェルからは `mise exec --` を通す。" />
        </p>
      </details>
    </Section>

    {SPECS.map((spec) => (
      <Section key={spec.heading} heading={spec.heading}>
        <SpecList rows={spec.rows} />
      </Section>
    ))}

    <Section heading="参考リンク">
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {LINKS.map((link) => (
          <li key={link.href}>
            <ExternalLink href={link.href}>{link.name}</ExternalLink>
          </li>
        ))}
      </ul>
    </Section>

    <p className="max-w-prose text-sm text-muted-foreground">
      <InlineCodeText copy="データベースと認証の設定は `docs/DATABASE_SETUP.md`、デプロイとロールバックは `docs/DEPLOYMENT.md`、新規プロジェクトへの流用は `docs/FORKING.md`。" />
    </p>
  </div>
);
