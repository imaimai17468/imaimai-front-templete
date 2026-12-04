import { userTable } from "@auth-schema";
import {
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
import { reportError } from "@/gateway/report-error";
import { avatarUrlForKey } from "@/gateway/user/avatar-url";
import {
  avatarContentMatchesMime,
  avatarExtensionForMime,
  isOwnAvatarKey,
} from "@/gateway/user/avatar/avatar-key";
import { AvatarBucket, AvatarKeyIds } from "@/gateway/user/avatar/bucket";
import {
  orNone,
  readUserRow,
  succeeded,
  writeUserRow,
  wroteOneRow,
} from "@/gateway/user/persistence";
import type { UserPersistenceError } from "@/gateway/user/persistence";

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
 * Where a key write left the row: holding the new key, holding something
 * else or gone, or unknown because a failed write's read-back failed too.
 */
type KeyWriteOutcome = "written" | "not-written" | "unknown";

/**
 * Settles a key write from the row read back after it. A write D1 reported
 * failed may still have been applied, so only the row says whether the new
 * object is referenced.
 */
const settleMissedKeyWrite = (
  reread: Option.Option<Option.Option<Option.Option<string>>>,
  key: string
): KeyWriteOutcome =>
  Option.match(reread, {
    onNone: (): KeyWriteOutcome => "unknown",
    onSome: (row): KeyWriteOutcome =>
      Option.match(
        Option.filter(Option.flatten(row), (held) => held === key),
        {
          onNone: (): KeyWriteOutcome => "not-written",
          onSome: (): KeyWriteOutcome => "written",
        }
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
>()("my-app/pages/profile/_gateway/avatar/update/UserAvatarKeys") {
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
 * removing it could leave the row referencing a deleted one.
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
>()("my-app/pages/profile/_gateway/avatar/update/AvatarWriter") {
  static readonly layerNoDeps = Layer.effect(
    AvatarWriter,
    Effect.gen(function* () {
      const bucket = yield* AvatarBucket;
      const keyIds = yield* AvatarKeyIds;
      const keys = yield* UserAvatarKeys;

      const replace = Effect.fn("AvatarWriter.replace")(function* (
        userId: string,
        file: File
      ) {
        const contentMatches = yield* Effect.promise(() =>
          avatarContentMatchesMime(file)
        );
        const fileExt = Option.filter(
          avatarExtensionForMime(file.type),
          () => contentMatches
        );
        if (Option.isNone(fileExt)) {
          return yield* AvatarTypeUnsupported.make();
        }

        const current = yield* orNone(
          "user.findAvatarKey",
          keys.find(userId)
        ).pipe(Effect.map(Option.flatten));
        if (Option.isNone(current)) {
          return yield* AvatarUploadFailed.make();
        }

        const previousKey = current.value;
        const keyId = yield* keyIds.next;
        const key = `${userId}/avatars/${keyId}.${fileExt.value}`;

        const uploaded = yield* succeeded(
          "user.upload",
          bucket.put(key, file, file.type)
        );
        if (!uploaded) {
          return yield* AvatarUploadFailed.make();
        }
        const publicUrl = avatarUrlForKey(key);

        const updatedAt = yield* DateTime.now;
        const wrote = yield* wroteOneRow(
          "user.setAvatarKey",
          keys.set(userId, previousKey, key, updatedAt)
        );
        const settled = yield* Match.value(wrote).pipe(
          Match.when("one-row", () =>
            Effect.succeed<KeyWriteOutcome>("written")
          ),
          Match.when("other-count", () =>
            Effect.succeed<KeyWriteOutcome>("not-written")
          ),
          Match.when("failed", () =>
            orNone("user.rereadAvatarKey", keys.find(userId)).pipe(
              Effect.map((reread) => settleMissedKeyWrite(reread, key))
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
              ),
              Effect.andThen(AvatarUploadFailed.make())
            )
          ),
          Match.exhaustive
        );

        if (Option.isNone(previousKey)) {
          return {
            avatarUrl: publicUrl,
            cleanup: "complete",
          } satisfies AvatarUpdated;
        }
        // The column is the only value on this path the gateway did not
        // build, so ownership is established here rather than assumed.
        if (!isOwnAvatarKey(previousKey.value, userId)) {
          yield* reportError(
            "user.removePrevious",
            AvatarKeyNotOwned.make({
              message: `${previousKey.value} does not belong to ${userId}`,
            })
          );
          return {
            avatarUrl: publicUrl,
            cleanup: "pending",
          } satisfies AvatarUpdated;
        }
        const removedPrevious = yield* succeeded(
          "user.removePrevious",
          bucket.remove(previousKey.value)
        );
        return {
          avatarUrl: publicUrl,
          cleanup: Match.value(removedPrevious).pipe(
            Match.when(true, (): AvatarUpdated["cleanup"] => "complete"),
            Match.when(false, (): AvatarUpdated["cleanup"] => "pending"),
            Match.exhaustive
          ),
        } satisfies AvatarUpdated;
      });

      return AvatarWriter.of({ replace });
    })
  );

  static readonly layer = AvatarWriter.layerNoDeps.pipe(
    Layer.provide(AvatarBucket.layer),
    Layer.provide(AvatarKeyIds.layer),
    Layer.provide(UserAvatarKeys.layer)
  );
}
