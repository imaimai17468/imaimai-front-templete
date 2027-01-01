import {
  Array,
  Context,
  Effect,
  Equal,
  Layer,
  Match,
  Option,
  Result,
  Schema,
  identity,
} from "effect";
import type { CloudBindings } from "void";
import { requireRuntimeBinding } from "void/_env";
import { isOwnAvatarKey } from "@/data/user/avatar/avatar-key";
import { reportError } from "@/shared/infrastructure/report-error";

/**
 * A cleanup job that deletes an object the row no longer references. Keys are
 * never reused, so once the row has moved off a key nothing points it back
 * there, and deleting the object cannot leave the row naming a deleted one.
 */
export class AvatarRemovalJob extends Schema.TaggedClass<AvatarRemovalJob>()(
  "remove",
  { key: Schema.String, userId: Schema.String }
) {}

/**
 * A cleanup job owed where a key write's outcome is unknown, because D1
 * reported the write failed and the read after it failed too. It waits, reads
 * the row again, and removes what the row does not hold, as
 * `unreferencedKeys` decides from `settleKeyWrite`. `previousKey` is the key
 * the writer read before its write, carried so the read can tell a write that
 * missed from one another upload overtook.
 */
export class AvatarSettlementJob extends Schema.TaggedClass<AvatarSettlementJob>()(
  "settle",
  {
    key: Schema.String,
    previousKey: Schema.OptionFromNullOr(Schema.String),
    userId: Schema.String,
  }
) {}

/**
 * A removal the avatar writer owes the bucket, run by the `avatar-cleanup`
 * Workflow after the request that owed it has answered. The Workflow validates
 * a payload with this schema when an instance starts, so the encoded side is
 * what a caller hands Cloudflare.
 */
export const AvatarCleanupJobSchema = Schema.toStandardSchemaV1(
  Schema.Union([AvatarRemovalJob, AvatarSettlementJob]).pipe(
    Schema.toTaggedUnion("_tag")
  )
);

export type AvatarCleanupJob = typeof AvatarCleanupJobSchema.Type;

/**
 * Where a key write left the row, read after the write: holding the new key;
 * still holding the key read before it; or holding neither, because another
 * upload replaced the row after this write or the row is gone.
 */
export type SettledKeyWrite = "written" | "not-written" | "neither-held";

/**
 * Settles a key write from the row read after it. A write D1 reported failed
 * may still have been applied, so only the row says whether the new object is
 * referenced. A row holding neither the new key nor the one read before
 * references neither object, whether or not this write landed first, and a
 * row that is gone holds no key.
 */
export const settleKeyWrite = (
  row: Option.Option<Option.Option<string>>,
  key: string,
  previousKey: Option.Option<string>
): SettledKeyWrite =>
  Match.value(Option.flatten(row)).pipe(
    Match.when(
      (held) => Option.contains(held, key),
      (): SettledKeyWrite => "written"
    ),
    Match.when(
      (held) => Equal.equals(held, previousKey),
      (): SettledKeyWrite => "not-written"
    ),
    Match.orElse((): SettledKeyWrite => "neither-held")
  );

/**
 * The objects a settled key write leaves the row not referencing: the
 * previous object after a write that landed, the new one after a write that
 * missed, and both where the row holds neither. The previous object may have
 * no other remover in that last case, because the upload that replaced the
 * row read the new key instead.
 */
export const unreferencedKeys = (
  settled: SettledKeyWrite,
  key: string,
  previousKey: Option.Option<string>
): readonly string[] =>
  Match.value(settled).pipe(
    Match.when("written", () => Option.toArray(previousKey)),
    Match.when("not-written", () => [key]),
    Match.when("neither-held", () => [key, ...Option.toArray(previousKey)]),
    Match.exhaustive
  );

/** A key the cleanup refused, because it names no object of this owner's. */
class AvatarKeyNotOwned extends Schema.TaggedError<
  AvatarKeyNotOwned,
  { readonly brand: unique symbol }
>()("AvatarKeyNotOwned", { message: Schema.String }) {}

/**
 * The keys among `keys` that name an object of `userId`'s, once each other
 * key has been reported under `event`. The row's column is a value the
 * gateway did not build, so ownership is established before any removal
 * rather than assumed.
 */
export const ownAvatarKeys = (
  event: string,
  userId: string,
  keys: readonly string[]
): Effect.Effect<readonly string[]> => {
  const [own, foreign] = Array.partition(keys, (key) =>
    Result.liftPredicate(key, (held) => isOwnAvatarKey(held, userId), identity)
  );

  return Effect.all(
    foreign.map((key) =>
      reportError(
        event,
        AvatarKeyNotOwned.make({
          message: `${key} does not belong to ${userId}`,
        })
      )
    )
  ).pipe(Effect.as(own));
};

/** Cloudflare refused to start a cleanup instance, or the binding is missing. */
export class AvatarCleanupNotStarted extends Schema.TaggedError<
  AvatarCleanupNotStarted,
  { readonly brand: unique symbol }
>()("AvatarCleanupNotStarted", { cause: Schema.Defect() }) {}

const WORKFLOW_BINDING = "WORKFLOW_AVATAR_CLEANUP";

const encodeJob = Schema.encodeEffect(AvatarCleanupJobSchema);

/**
 * Starts the `avatar-cleanup` Workflow on a job.
 *
 * A service rather than a direct binding call so a test drives the writer's
 * scheduling arms without a Workflow binding. The binding is read when a job
 * is scheduled rather than when the layer is built, because Void installs the
 * request's bindings for the run alone.
 */
export class AvatarCleanup extends Context.Service<
  AvatarCleanup,
  {
    readonly schedule: (
      job: AvatarCleanupJob
    ) => Effect.Effect<void, AvatarCleanupNotStarted>;
  }
>()("my-app/features/profile/avatar-cleanup.server/AvatarCleanup") {
  static readonly layer = Layer.succeed(
    AvatarCleanup,
    AvatarCleanup.of({
      schedule: (job) =>
        encodeJob(job).pipe(
          Effect.orDie,
          Effect.flatMap((params) =>
            Effect.tryPromise({
              catch: (cause) => AvatarCleanupNotStarted.make({ cause }),
              try: () =>
                requireRuntimeBinding<CloudBindings[typeof WORKFLOW_BINDING]>(
                  WORKFLOW_BINDING
                ).create({ params }),
            })
          ),
          Effect.asVoid
        ),
    })
  );
}
