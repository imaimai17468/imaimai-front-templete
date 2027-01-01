import { userTable } from "@auth-schema";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Layer,
  Match,
  Option,
  Schema,
} from "effect";
import { eq, isNull } from "void/db";
import type { SQL } from "void/db";
import { avatarUrlForKey } from "@/data/user/avatar-url";
import {
  avatarContentMatchesMime,
  avatarExtensionForMime,
} from "@/data/user/avatar/avatar-key";
import { AvatarBucket, AvatarKeyIds } from "@/data/user/avatar/bucket";
import {
  orNone,
  readUserRow,
  succeeded,
  writeUserRow,
  wroteOneRow,
} from "@/data/user/persistence";
import type { UserPersistenceError } from "@/data/user/persistence";
import { reportError } from "@/shared/infrastructure/report-error";
import {
  AvatarCleanup,
  AvatarRemovalJob,
  AvatarSettlementJob,
  ownAvatarKeys,
  settleKeyWrite,
  unreferencedKeys,
} from "./avatar-cleanup.server.ts";
import type {
  AvatarCleanupJob,
  SettledKeyWrite,
} from "./avatar-cleanup.server.ts";

export class AvatarTypeUnsupported extends Schema.TaggedError<
  AvatarTypeUnsupported,
  { readonly brand: unique symbol }
>()("AvatarTypeUnsupported", {}) {}

export class AvatarUploadFailed extends Schema.TaggedError<
  AvatarUploadFailed,
  { readonly brand: unique symbol }
>()("AvatarUploadFailed", {}) {}

/** A cleanup job Cloudflare did not start, naming the objects it would have removed. */
class AvatarCleanupUnscheduled extends Schema.TaggedError<
  AvatarCleanupUnscheduled,
  { readonly brand: unique symbol }
>()("AvatarCleanupUnscheduled", { message: Schema.String }) {}

/**
 * What a call did about the objects its row no longer references: none was
 * left to it, a cleanup job was scheduled for each, or scheduling a job failed
 * and that failure was reported. An object of another user's is never this
 * writer's to remove, so it is reported and leaves nothing owed.
 */
export type AvatarCleanupState = "nothing-owed" | "scheduled" | "not-scheduled";

/**
 * Where a key write left the row as far as the call can tell: settled from
 * D1's count or the row read back after it, or unknown, because a failed
 * write's read-back failed too.
 */
type KeyWriteOutcome = SettledKeyWrite | "unknown";

/** The state of a cleanup from whether each job it needed was scheduled. */
const cleanupState = (scheduled: readonly boolean[]): AvatarCleanupState =>
  Match.value(scheduled).pipe(
    Match.when(
      Array.isReadonlyArrayEmpty,
      (): AvatarCleanupState => "nothing-owed"
    ),
    Match.when(
      (each) => each.includes(false),
      (): AvatarCleanupState => "not-scheduled"
    ),
    Match.orElse((): AvatarCleanupState => "scheduled")
  );

export interface AvatarUpdated {
  readonly avatarUrl: string;
  readonly cleanup: AvatarCleanupState;
}

/**
 * The condition that the row still holds `previousKey`. SQL's `=` never
 * matches a null, so a row read with no key is matched with `is null`.
 */
const avatarKeyStillHeld = (previousKey: Option.Option<string>): SQL =>
  Option.match(previousKey, {
    onNone: () => isNull(userTable.avatarKey),
    onSome: (read) => eq(userTable.avatarKey, read),
  });

/**
 * The `avatarKey` column of a user's own row.
 *
 * A service rather than a direct query so a test drives the settlement arms
 * without a D1 binding.
 */
export class UserAvatarKeys extends Context.Service<
  UserAvatarKeys,
  {
    readonly find: (
      userId: string
    ) => Effect.Effect<
      Option.Option<Option.Option<string>>,
      UserPersistenceError
    >;
    /**
     * Points the row at `avatarKey` only while it still holds `previousKey`,
     * the key `find` returned, and reports the rows touched: zero once another
     * write has replaced that key in between.
     */
    readonly set: (
      userId: string,
      previousKey: Option.Option<string>,
      avatarKey: string,
      updatedAt: DateTime.Utc
    ) => Effect.Effect<number, UserPersistenceError>;
  }
>()("my-app/features/profile/avatar-update.server/UserAvatarKeys") {
  static readonly layer = Layer.succeed(
    UserAvatarKeys,
    UserAvatarKeys.of({
      find: (userId) =>
        readUserRow(userId).pipe(
          Effect.map(Option.map((row) => Option.fromNullOr(row.avatarKey)))
        ),
      set: (userId, previousKey, avatarKey, updatedAt) =>
        writeUserRow(
          userId,
          { avatarKey },
          updatedAt,
          avatarKeyStillHeld(previousKey)
        ),
    })
  );
}

/**
 * The writer `AvatarWriter.layerNoDeps` provides, over the bucket, the key
 * ids, the row's key column and the cleanup scheduler it reads from the
 * context.
 */
const avatarWriter = Effect.gen(function* () {
  const bucket = yield* AvatarBucket;
  const keyIds = yield* AvatarKeyIds;
  const keys = yield* UserAvatarKeys;
  const cleanup = yield* AvatarCleanup;

  /**
   * Schedules `job` and answers whether Cloudflare started it, reporting a
   * refusal with the objects `left` names.
   */
  const scheduleJob = (job: AvatarCleanupJob, left: string) =>
    cleanup.schedule(job).pipe(
      Effect.as(true),
      Effect.catchTags({
        AvatarCleanupNotStarted: (error) =>
          reportError("user.scheduleCleanup", error.cause).pipe(
            Effect.andThen(
              reportError(
                "user.scheduleCleanup",
                AvatarCleanupUnscheduled.make({
                  message: `${left} stays in the bucket, because its cleanup could not be scheduled`,
                })
              )
            ),
            Effect.as(false)
          ),
      })
    );

  /** Schedules the removal of each of `unreferenced` the user owns. */
  const scheduleRemovals = (userId: string, unreferenced: readonly string[]) =>
    ownAvatarKeys("user.removePrevious", userId, unreferenced).pipe(
      Effect.flatMap((own) =>
        Effect.all(
          own.map((key) =>
            scheduleJob(AvatarRemovalJob.make({ key, userId }), key)
          )
        )
      ),
      Effect.map(cleanupState)
    );

  /** Schedules the settlement of a key write whose outcome is unknown. */
  const scheduleSettlement = (
    userId: string,
    key: string,
    previousKey: Option.Option<string>
  ) =>
    scheduleJob(
      AvatarSettlementJob.make({ key, previousKey, userId }),
      `${key} or ${Option.getOrElse(previousKey, () => "no key")}`
    );

  const replace = Effect.fn("AvatarWriter.replace")(function* (
    userId: string,
    file: File
  ) {
    const contentMatches = yield* Effect.promise(() =>
      avatarContentMatchesMime(file)
    );

    const fileExt = yield* Effect.fromOption(
      Option.filter(avatarExtensionForMime(file.type), () => contentMatches),
      () => AvatarTypeUnsupported.make()
    );

    const previousKey = yield* orNone(
      "user.findAvatarKey",
      keys.find(userId)
    ).pipe(
      Effect.map(Option.flatten),
      Effect.flatMap(Effect.fromOption(() => AvatarUploadFailed.make()))
    );

    const keyId = yield* keyIds.next;
    const key = `${userId}/avatars/${keyId}.${fileExt}`;

    yield* succeeded("user.upload", bucket.put(key, file, file.type)).pipe(
      Effect.filterOrFail(
        (uploaded) => uploaded,
        () => AvatarUploadFailed.make()
      )
    );
    const publicUrl = avatarUrlForKey(key);

    const updatedAt = yield* DateTime.now;

    const wrote = yield* wroteOneRow(
      "user.setAvatarKey",
      keys.set(userId, previousKey, key, updatedAt)
    );

    const settled = yield* Match.value(wrote).pipe(
      Match.when("one-row", () => Effect.succeed<KeyWriteOutcome>("written")),
      Match.when("other-count", () =>
        Effect.succeed<KeyWriteOutcome>("not-written")
      ),
      Match.when("failed", () =>
        orNone("user.rereadAvatarKey", keys.find(userId)).pipe(
          Effect.map((reread) =>
            reread.pipe(
              Option.map((row) => settleKeyWrite(row, key, previousKey)),
              Option.getOrElse((): KeyWriteOutcome => "unknown")
            )
          )
        )
      ),
      Match.exhaustive
    );

    const cleanupLeft = yield* Match.value(settled).pipe(
      Match.when("unknown", () =>
        scheduleSettlement(userId, key, previousKey).pipe(
          Effect.andThen(AvatarUploadFailed.make())
        )
      ),
      Match.orElse((known) =>
        scheduleRemovals(
          userId,
          unreferencedKeys(known, key, previousKey)
        ).pipe(
          Effect.filterOrFail(
            () => known === "written",
            () => AvatarUploadFailed.make()
          )
        )
      )
    );

    return {
      avatarUrl: publicUrl,
      cleanup: cleanupLeft,
    } satisfies AvatarUpdated;
  });

  return { replace };
});

/**
 * Replaces a user's avatar object and the key their row points at.
 *
 * The new object is uploaded before the key write, and every object the row
 * stops referencing is removed afterwards by an `avatar-cleanup` Workflow job
 * the call schedules, which Cloudflare retries while the removal fails. The
 * previous object's removal is scheduled only once the row is known to hold
 * the new key, either because the update reported one touched row or because
 * reading the row back after a reported failure found the key, so the row
 * never references a deleted object. The update applies only while the row
 * still holds the key this call read, so of two uploads that read the same key
 * one wins, and the other schedules the removal of its own new object and
 * answers `AvatarUploadFailed`, as any other missed write does. A write D1
 * reports failed may still have been applied, so where the read-back fails too
 * the call schedules a job that waits, reads the row again, and removes what
 * the row does not hold. Where the read-back finds the row holding neither
 * key, because another upload replaced it after this write or the row is gone,
 * it references neither the new object nor the previous one, so both removals
 * are scheduled: the previous one may have no other remover, because the
 * upload that replaced it read this call's key instead.
 *
 * An object the row does not reference stays with no job to remove it only
 * where Cloudflare refused to start that job, which the call reports as
 * `AvatarCleanupUnscheduled` naming the object, or where the previous key
 * names another user's object, which it reports as `AvatarKeyNotOwned` and
 * never removes.
 */
export class AvatarWriter extends Context.Service<
  AvatarWriter,
  {
    readonly replace: (
      userId: string,
      file: File
    ) => Effect.Effect<
      AvatarUpdated,
      AvatarTypeUnsupported | AvatarUploadFailed
    >;
  }
>()("my-app/features/profile/avatar-update.server/AvatarWriter") {
  static readonly layerNoDeps = Layer.effect(AvatarWriter, avatarWriter);

  static readonly layer = AvatarWriter.layerNoDeps.pipe(
    Layer.provide(AvatarBucket.layer),
    Layer.provide(AvatarCleanup.layer),
    Layer.provide(AvatarKeyIds.layer),
    Layer.provide(UserAvatarKeys.layer)
  );
}
