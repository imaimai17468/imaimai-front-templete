import type { Spec } from "./home.content.ts";
import { InlineCodeText } from "./inline-code-text.tsx";

export const SpecRows = ({ rows }: { readonly rows: Spec["rows"] }) => (
  <dl className="flex flex-col gap-3">
    {rows.map((row) => (
      <div key={row.term} className="flex flex-col gap-1 sm:flex-row sm:gap-6">
        <dt className="text-sm font-medium text-foreground sm:w-48 sm:shrink-0">
          <InlineCodeText copy={row.term} />
        </dt>
        <dd className="max-w-prose text-sm text-muted-foreground">
          <InlineCodeText copy={row.detail} />
        </dd>
      </div>
    ))}
  </dl>
);
