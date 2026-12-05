import { userTable } from "@auth-schema";
import {
  Context,
  DateTime,
  Effect,
  Equal,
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
  isOwnAvatarKey,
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

export class AvatarTypeUnsupported extends Schema.TaggedError<
  AvatarTypeUnsupported,
  { readonly brand: unique symbol }
>()("AvatarTypeUnsupported", {}) {}

export class AvatarUploadFailed extends Schema.TaggedError<
  AvatarUploadFailed,
  { readonly brand: unique symbol }
>()("AvatarUploadFailed", {}) {}

/** An uploaded object the rollback delete failed to remove from the bucket. */
class AvatarObjectOrphaned extends Schema.TaggedError<
  AvatarObjectOrphaned,
  { readonly brand: unique symbol }
>()("AvatarObjectOrphaned", { message: Schema.String }) {}

/** An uploaded object kept because the row may point at it after a write D1 reported failed. */
class AvatarWriteUnsettled extends Schema.TaggedError<
  AvatarWriteUnsettled,
  { readonly brand: unique symbol }
>()("AvatarWriteUnsettled", { message: Schema.String }) {}

/**
 * Where a key write left the row: holding the new key; still holding the key
 * read before it; holding neither, because another upload replaced the row
 * after this write; or unknown, because a failed write's read-back failed too.
 */
type KeyWriteOutcome = "written" | "not-written" | "neither-held" | "unknown";

/**
 * Settles a key write from the row read back after it. A write D1 reported
 * failed may still have been applied, so only the row says whether the new
 * object is referenced. A row holding neither the new key nor the one read
 * before references neither object, whether or not this write landed first,
 * and a row that is gone holds no key.
 */
const settleMissedKeyWrite = (
  reread: Option.Option<Option.Option<Option.Option<string>>>,
  key: string,
  previousKey: Option.Option<string>
): KeyWriteOutcome =>
  Option.match(reread, {
    onNone: (): KeyWriteOutcome => "unknown",
    onSome: (row): KeyWriteOutcome =>
      Match.value(Option.flatten(row)).pipe(
        Match.when(
          (held) => Option.contains(held, key),
          (): KeyWriteOutcome => "written"
        ),
        Match.when(
          (held) => Equal.equals(held, previousKey),
          (): KeyWriteOutcome => "not-written"
        ),
        Match.orElse((): KeyWriteOutcome => "neither-held")
      ),
  });

/** A stored key the cleanup refused, because it names no object of this owner's. */
class AvatarKeyNotOwned extends Schema.TaggedError<
  AvatarKeyNotOwned,
  { readonly brand: unique symbol }
>()("AvatarKeyNotOwned", { message: Schema.String }) {}

export interface AvatarUpdated {
  readonly avatarUrl: string;
  readonly cleanup: "complete" | "pending";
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
 * A service rather than a direct query so a test drives the rollback arms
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
 * ids and the row's key column it reads from the context.
 */
const avatarWriter = Effect.gen(function* () {
  const bucket = yield* AvatarBucket;
  const keyIds = yield* AvatarKeyIds;
  const keys = yield* UserAvatarKeys;

  /** Removes an upload the row does not reference, reporting it when it stays. */
  const rollbackUpload = (key: string): Effect.Effect<void> =>
    succeeded("user.rollbackUpload", bucket.remove(key)).pipe(
      Effect.flatMap((rolledBack) =>
        Match.value(rolledBack).pipe(
          Match.when(true, () => Effect.void),
          Match.when(false, () =>
            reportError(
              "user.rollbackUpload",
              AvatarObjectOrphaned.make({
                message: `${key} was left in the bucket`,
              })
            )
          ),
          Match.exhaustive
        )
      )
    );

  /**
   * Removes the object the row held before, once the row no longer holds it,
   * and answers whether the cleanup completed.
   */
  const removePrevious = (
    userId: string,
    previousKey: Option.Option<string>
  ): Effect.Effect<AvatarUpdated["cleanup"]> =>
    Option.match(previousKey, {
      onNone: () => Effect.succeed<AvatarUpdated["cleanup"]>("complete"),
      // The column is the only value on this path the gateway did not
      // build, so ownership is established here rather than assumed.
      onSome: (previous) =>
        Match.value(isOwnAvatarKey(previous, userId)).pipe(
          Match.when(false, () =>
            reportError(
              "user.removePrevious",
              AvatarKeyNotOwned.make({
                message: `${previous} does not belong to ${userId}`,
              })
            ).pipe(Effect.as<AvatarUpdated["cleanup"]>("pending"))
          ),
          Match.when(true, () =>
            succeeded("user.removePrevious", bucket.remove(previous)).pipe(
              Effect.map((removed): AvatarUpdated["cleanup"] =>
                Match.value(removed).pipe(
                  Match.when(true, (): AvatarUpdated["cleanup"] => "complete"),
                  Match.when(false, (): AvatarUpdated["cleanup"] => "pending"),
                  Match.exhaustive
                )
              )
            )
          ),
          Match.exhaustive
        ),
    });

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
          Effect.map((reread) => settleMissedKeyWrite(reread, key, previousKey))
        )
      ),
      Match.exhaustive
    );
    yield* Match.value(settled).pipe(
      Match.when("written", () => Effect.void),
      Match.when("unknown", () =>
        reportError(
          "user.setAvatarKey",
          AvatarWriteUnsettled.make({
            message: `${key} was kept, because the row may hold it rather than ${Option.getOrElse(previousKey, () => "no key")}`,
          })
        ).pipe(Effect.andThen(AvatarUploadFailed.make()))
      ),
      Match.when("not-written", () =>
        rollbackUpload(key).pipe(Effect.andThen(AvatarUploadFailed.make()))
      ),
      Match.when("neither-held", () =>
        rollbackUpload(key).pipe(
          Effect.andThen(removePrevious(userId, previousKey)),
          Effect.andThen(AvatarUploadFailed.make())
        )
      ),
      Match.exhaustive
    );

    const cleanup = yield* removePrevious(userId, previousKey);
    return { avatarUrl: publicUrl, cleanup } satisfies AvatarUpdated;
  });

  return { replace };
});

/**
 * Replaces a user's avatar object and the key their row points at.
 *
 * The previous object is removed only once the row is known to hold the new
 * key, either because the update reported one touched row or because reading
 * the row back after a reported failure found the key, so a failure between
 * the two leaves an unreferenced object rather than a row referencing a
 * deleted one. The update applies only while the row still holds the key this
 * call read, so of two uploads that read the same key one wins, and the other
 * removes its own new object and answers `AvatarUploadFailed` through the same
 * rollback as any other missed write. A write D1 reports failed may still have
 * been applied, so where the read-back fails too the new object is kept, since
 * removing it could leave the row referencing a deleted one. Where the
 * read-back finds the row holding neither key, because another upload replaced
 * it after this write or the row is gone, it references neither the new object
 * nor the previous one, so both are removed: the previous one may have no
 * other remover, because the upload that replaced it read this call's key
 * instead.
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
    Layer.provide(AvatarKeyIds.layer),
    Layer.provide(UserAvatarKeys.layer)
  );
}
