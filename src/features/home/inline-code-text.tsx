import { splitInlineCode } from "./inline-code.ts";
import { InlineSegment } from "./inline-segment.tsx";

/** Page copy whose backtick-quoted runs render as code. */
export const InlineCodeText = ({ copy }: { readonly copy: string }) =>
  splitInlineCode(copy).map((segment) => (
    <InlineSegment key={segment.start} segment={segment} />
  ));
