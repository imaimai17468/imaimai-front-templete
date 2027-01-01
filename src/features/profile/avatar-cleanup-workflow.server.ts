import type { WorkflowStepConfig } from "cloudflare:workers";
import {
  Array,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Schema,
} from "effect";
import { AvatarBucket } from "@/data/user/avatar/bucket";
import type { UserPersistenceError } from "@/data/user/persistence";
import { reportError } from "@/shared/infrastructure/report-error";
import {
  AvatarCleanupJobSchema,
  ownAvatarKeys,
  settleKeyWrite,
  unreferencedKeys,
} from "./avatar-cleanup.server.ts";
import type { AvatarCleanupJob } from "./avatar-cleanup.server.ts";
import { UserAvatarKeys } from "./avatar-update.server.ts";

/** A step that failed on every attempt Cloudflare made. */
class AvatarCleanupStepFailed extends Schema.TaggedError<
  AvatarCleanupStepFailed,
  { readonly brand: unique symbol }
>()("AvatarCleanupStepFailed", { cause: Schema.Defect() }) {}

/** Objects a job leaves in the bucket, because a step failed on every attempt. */
class AvatarCleanupAbandoned extends Schema.TaggedError<
  AvatarCleanupAbandoned,
  { readonly brand: unique symbol }
>()("AvatarCleanupAbandoned", { message: Schema.String }) {}

/**
 * Reports the objects `left` names once the effect has failed on every
 * attempt, so Workers Logs names each object a job gave up on.
 */
const reportAbandoned =
  (left: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    effect.pipe(
      Effect.tapError(() =>
        reportError(
          "avatarCleanup.abandoned",
          AvatarCleanupAbandoned.make({
            message: `${left} stays in the bucket, because its cleanup failed on every attempt`,
          })
        )
      )
    );

/**
 * What a step answers, which Cloudflare stores and replays when it runs the
 * instance again: the keys the step decided to remove, or the one it removed.
 */
type StepOutput = readonly string[];

/**
 * The part of Cloudflare's `WorkflowStep` the cleanup calls. A real
 * `WorkflowStep` is one, and a test hands in its own.
 */
interface WorkflowSteps {
  readonly do: (
    name: string,
    config: WorkflowStepConfig,
    callback: () => Promise<StepOutput>
  ) => Promise<StepOutput>;
  readonly sleep: (name: string, duration: number) => Promise<void>;
}

/**
 * How Cloudflare retries a step whose attempt failed: a removal or a read
 * against R2 or D1 that fails is usually transient, so the delay grows from
 * ten seconds over five retries before the instance is marked errored.
 */
const RETRIED_STEP: WorkflowStepConfig = {
  retries: { backoff: "exponential", delay: "10 seconds", limit: 5 },
};

/**
 * How long a settlement waits before it reads the row. A settlement is owed
 * because reading the row failed a moment ago, so the wait gives D1 time to
 * answer again before the first attempt.
 */
const SETTLE_DELAY = Duration.minutes(1);

/**
 * The steps of one Workflow instance. `do` runs `attempt` as one step, which
 * Cloudflare runs again while it fails and replays from its stored answer
 * once it succeeded, and `sleep` pauses the instance.
 *
 * A service so a test drives the cleanup with steps of its own.
 */
export class CleanupSteps extends Context.Service<
  CleanupSteps,
  {
    readonly do: (
      name: string,
      attempt: Effect.Effect<StepOutput, UserPersistenceError>
    ) => Effect.Effect<StepOutput, AvatarCleanupStepFailed>;
    readonly sleep: (
      name: string,
      duration: Duration.Duration
    ) => Effect.Effect<void, AvatarCleanupStepFailed>;
  }
>()("my-app/features/profile/avatar-cleanup-workflow.server/CleanupSteps") {
  /**
   * The steps of the instance Cloudflare runs with `step`. Each attempt runs
   * with the services of the step that started it, and its failure rejects
   * the step's callback, because a rejection is what makes Cloudflare retry
   * it.
   */
  static readonly layerFor = (step: WorkflowSteps) =>
    Layer.succeed(
      CleanupSteps,
      CleanupSteps.of({
        do: (name, attempt) =>
          Effect.context().pipe(
            Effect.flatMap((services) =>
              Effect.tryPromise({
                catch: (cause) => AvatarCleanupStepFailed.make({ cause }),
                try: () =>
                  step.do(name, RETRIED_STEP, () =>
                    Effect.runPromiseWith(services)(attempt)
                  ),
              })
            )
          ),
        sleep: (name, duration) =>
          Effect.tryPromise({
            catch: (cause) => AvatarCleanupStepFailed.make({ cause }),
            try: () => step.sleep(name, Duration.toMillis(duration)),
          }),
      })
    );
}

/**
 * Runs one cleanup job: settles a key write where the job asks for it, then
 * removes each object the row does not reference, one step per object so a
 * removal that succeeded is not repeated when a later one is retried, and
 * answers the keys it removed. Each failed attempt is written to Workers Logs
 * before Cloudflare retries it, and each object left once a step gave up is
 * reported by key, the other removals still running before the job fails.
 */
export const cleanUpAvatar = Effect.fn("cleanUpAvatar")(function* (
  job: AvatarCleanupJob
): Effect.fn.Return<
  StepOutput,
  AvatarCleanupStepFailed,
  CleanupSteps | AvatarBucket | UserAvatarKeys
> {
  const steps = yield* CleanupSteps;
  const bucket = yield* AvatarBucket;
  const keys = yield* UserAvatarKeys;

  const unreferenced = yield* AvatarCleanupJobSchema.match(job, {
    remove: ({ key }) => Effect.succeed<StepOutput>([key]),
    settle: ({ key, previousKey, userId }) =>
      steps.sleep("wait for the key write", SETTLE_DELAY).pipe(
        Effect.andThen(
          steps.do(
            "read the row",
            Effect.suspend(() => keys.find(userId)).pipe(
              Effect.tapError((error) =>
                reportError("avatarCleanup.readRow", error.cause)
              ),
              Effect.map((row) =>
                unreferencedKeys(
                  settleKeyWrite(row, key, previousKey),
                  key,
                  previousKey
                )
              )
            )
          )
        ),
        reportAbandoned(
          `${key} or ${Option.getOrElse(previousKey, () => "no key")}`
        )
      ),
  });

  const own = yield* ownAvatarKeys(
    "avatarCleanup.remove",
    job.userId,
    unreferenced
  );

  const removals = yield* Effect.all(
    own.map((key) =>
      steps
        .do(
          `remove ${key}`,
          Effect.suspend(() => bucket.remove(key)).pipe(
            Effect.tapError((error) =>
              reportError("avatarCleanup.remove", error.cause)
            ),
            Effect.as<StepOutput>([key])
          )
        )
        .pipe(reportAbandoned(key))
    ),
    { mode: "result" }
  );

  const [removed, abandoned] = Array.partition(removals, (removal) => removal);

  return yield* Array.match(abandoned, {
    onEmpty: () => Effect.succeed(removed.flat()),
    onNonEmpty: ([first]) => Effect.fail(first),
  });
});

/**
 * Runs `job` as the `avatar-cleanup` Workflow's instance over `step`, against
 * the bucket and the row Void binds for the instance, and answers the keys it
 * removed, which Cloudflare keeps as the instance's output. Where a step
 * failed on every attempt, the Promise rejects with that step's own error,
 * which marks the instance errored.
 */
export const runAvatarCleanup = (
  job: AvatarCleanupJob,
  step: WorkflowSteps
): Promise<StepOutput> =>
  Effect.runPromise(
    cleanUpAvatar(job).pipe(
      Effect.catchTag("AvatarCleanupStepFailed", (failed) =>
        Effect.die(failed.cause)
      ),
      Effect.provide(
        Layer.mergeAll(
          CleanupSteps.layerFor(step),
          AvatarBucket.layer,
          UserAvatarKeys.layer
        )
      )
    )
  );
