import type { CopyRun } from "./inline-code.ts";

/** One run of copy, in the monospace face where it is machine text. */
export const InlineSegment = ({ segment }: { readonly segment: CopyRun }) => {
  if (segment.kind === "code") {
    return <code className="font-mono text-foreground">{segment.value}</code>;
  }

  return segment.value;
};
