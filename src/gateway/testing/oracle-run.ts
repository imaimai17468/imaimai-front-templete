import { Effect } from "effect";
import type { Exit } from "effect";

/**
 * Runs an oracle driver's Effect to the Promise `oracleProperty` from
 * `@tanstack/oracles` awaits, so the framework's boundary sits in this file.
 */
export const runForOracle = <A, E>(effect: Effect.Effect<A, E>): Promise<A> =>
  Effect.runPromise(effect);

/** Runs an Effect to its `Exit`, for a driver that records a failure. */
export const runExitForOracle = <A, E>(
  effect: Effect.Effect<A, E>
): Promise<Exit.Exit<A, E>> => Effect.runPromiseExit(effect);
