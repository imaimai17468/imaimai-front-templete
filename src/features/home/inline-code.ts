import { Array, identity, Match, Option, Result, String } from "effect";

/** A run of page copy, either prose or literal machine text. */
export interface CopyRun {
  readonly kind: "code" | "text";
  /** Where the run begins in the copy, which tells two equal runs apart. */
  readonly start: number;
  readonly value: string;
}

// Splitting at every backtick leaves the runs inside a pair at the odd indices.
const kindAt = (index: number): CopyRun["kind"] =>
  Match.value(index % 2).pipe(
    Match.when(1, (): CopyRun["kind"] => "code"),
    Match.orElse((): CopyRun["kind"] => "text")
  );

/**
 * The runs that pair up, and the run after a last backtick left unpaired. An
 * odd count of backticks splits into an even count of runs, so the last run
 * then opened no pair and is prose.
 */
const pairRuns = (runs: readonly string[]) =>
  Match.value(runs.length % 2).pipe(
    Match.when(0, () => ({
      paired: runs.slice(0, -1),
      unpaired: Array.last(runs),
    })),
    Match.orElse(() => ({ paired: runs, unpaired: Option.none<string>() }))
  );

/**
 * Splits copy at its backticks, so the path or command a backtick pair holds
 * renders in the monospace face and the prose around it does not. An empty run,
 * as between two adjacent pairs, is dropped, and an unpaired backtick stays in
 * the prose as it was typed.
 */
export const splitInlineCode = (copy: string): readonly CopyRun[] => {
  const { paired, unpaired } = pairRuns(copy.split("`"));

  const pairedRuns = Array.filterMap(paired, (value, index) =>
    Result.liftPredicate(value, String.isNonEmpty, identity).pipe(
      Result.map((run): CopyRun => ({
        kind: kindAt(index),
        start: paired
          .slice(0, index)
          .reduce((offset, earlier) => offset + earlier.length + 1, 0),
        value: run,
      }))
    )
  );

  return Option.match(unpaired, {
    onNone: () => pairedRuns,
    onSome: (rest) => [
      ...pairedRuns,
      {
        kind: "text",
        start: copy.length - rest.length - 1,
        value: `\`${rest}`,
      } satisfies CopyRun,
    ],
  });
};
