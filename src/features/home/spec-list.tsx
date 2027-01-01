import {
  DISCLOSURE_SUMMARY_CLASS,
  DisclosureChevron,
} from "./disclosure-chevron.tsx";
import type { Spec } from "./home.content.ts";
import { SpecRows } from "./spec-rows.tsx";

/** How many rows a list shows before the rest wait behind "もっと見る". */
const SUMMARY_ROW_COUNT = 4;

/** The first rows of a spec, with the rest folded under a control that opens them. */
export const SpecList = ({ rows }: { readonly rows: Spec["rows"] }) => {
  const rest = rows.slice(SUMMARY_ROW_COUNT);

  return (
    <div className="flex flex-col gap-3">
      <SpecRows rows={rows.slice(0, SUMMARY_ROW_COUNT)} />
      {rest.length > 0 && (
        <details className="group">
          <summary className={DISCLOSURE_SUMMARY_CLASS}>
            <span className="group-open:hidden">{`もっと見る（残り ${rest.length} 件）`}</span>
            <span className="hidden group-open:inline">閉じる</span>
            <DisclosureChevron />
          </summary>
          <div className="pt-3">
            <SpecRows rows={rest} />
          </div>
        </details>
      )}
    </div>
  );
};
