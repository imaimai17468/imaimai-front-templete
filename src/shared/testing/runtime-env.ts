import { Effect } from "effect";
import { withRuntimeEnv } from "void/_env";
import type { RuntimeEnv } from "void/_env";

/**
 * Runs `effect` with `env` as the bindings Void hands a request, through
 * Void's request env, an `AsyncLocalStorage`, so nothing is left installed
 * once the run ends and a file that runs later in the same worker finds no
 * binding.
 */
export const withinRuntimeEnv =
  (env: RuntimeEnv) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.context<R>().pipe(
      Effect.flatMap((context) =>
        Effect.promise((signal) =>
          withRuntimeEnv(env, () =>
            Effect.runPromiseExitWith(context)(effect, { signal })
          )
        )
      ),
      Effect.flatten
    );
