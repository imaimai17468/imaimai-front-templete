import { userTable } from "@auth-schema";
import { DateTime, Effect, Option, Schema, Struct } from "effect";
import { and, db, eq } from "void/db";
import type { SQL } from "void/db";
import { reportError } from "@/shared/infrastructure/report-error";

/**
 * A D1 row read or write, or an R2 object read or write on a user's behalf,
 * that did not complete.
 *
 * One type covers both stores because nothing above discriminates them.
 */
export class UserPersistenceError extends Schema.TaggedError<
  UserPersistenceError,
  { readonly brand: unique symbol }
>()("UserPersistenceError", { cause: Schema.Defect() }) {}

/** A write the store reported as touching a number of rows nobody expects. */
class UnexpectedRowCount extends Schema.TaggedError<
  UnexpectedRowCount,
  { readonly brand: unique symbol }
>()("UnexpectedRowCount", { message: Schema.String }) {}

export const persistenceEffect = <A>(
  run: () => Promise<A>
): Effect.Effect<A, UserPersistenceError> =>
  Effect.tryPromise({
    catch: (cause) => UserPersistenceError.make({ cause }),
    try: run,
  });

/**
 * The catch arm that turns a persistence failure into a defect.
 *
 * The tag is named rather than caught with `Effect.orDie`, so a failure added
 * to an operation later lands in the error channel its caller has to discharge
 * instead of disappearing here.
 */
export const dieOnPersistenceError = {
  UserPersistenceError: (error: UserPersistenceError) =>
    Effect.die(error.cause),
};

/** One user's row, or `None` when no row carries `userId`. */
export const readUserRow = (
  userId: string
): Effect.Effect<
  Option.Option<typeof userTable.$inferSelect>,
  UserPersistenceError
> =>
  persistenceEffect(() =>
    db
      .select()
      .from(userTable)
      .where(eq(userTable.id, userId))
      .then(([row]) => Option.fromNullishOr(row))
  );

/**
 * The columns a profile write sets beside `updatedAt`, which it always sets.
 *
 * Each column is named here, because the helper below takes the row's id as an
 * argument: whatever this type admits is writable without the authorization
 * boundary the two writers hold. A third column is an edit to this line.
 */
type UserRowUpdate = Partial<
  Pick<typeof userTable.$inferInsert, "avatarKey" | "name">
>;

/**
 * Writes `columns` onto one user's row and reports how many rows the store
 * touched, so a caller can reject a write that addressed nobody.
 *
 * Each of `stillHolds` is and-ed with the id match, so it can only narrow the
 * write to a row that still holds what the caller read, never reach another
 * user's row. A write whose condition no longer holds touches zero rows.
 */
export const writeUserRow = (
  userId: string,
  columns: UserRowUpdate,
  updatedAt: DateTime.Utc,
  ...stillHolds: SQL[]
): Effect.Effect<number, UserPersistenceError> =>
  persistenceEffect(() =>
    db
      .update(userTable)
      .set(Struct.assign(columns, { updatedAt: DateTime.toDateUtc(updatedAt) }))
      .where(and(eq(userTable.id, userId), ...stillHolds))
      .returning({ id: userTable.id })
      .then((rows) => rows.length)
  );

/**
 * The value the effect produced, or `None` once the cause has been written to
 * Workers Logs under `event`.
 */
export const orNone = <A>(
  event: string,
  effect: Effect.Effect<A, UserPersistenceError>
): Effect.Effect<Option.Option<A>> =>
  effect.pipe(
    Effect.asSome,
    Effect.catchTags({
      UserPersistenceError: (error) =>
        reportError(event, error.cause).pipe(Effect.as(Option.none<A>())),
    })
  );

/**
 * How a write that addressed one row ended: it touched that row, it touched
 * another count of rows, or it failed outright. Only a failure leaves open
 * whether D1 applied it, because a count is D1's own answer.
 */
type RowWrite = "one-row" | "other-count" | "failed";

/**
 * How the write ended. A count other than one reaches Workers Logs under
 * `event` as an `UnexpectedRowCount`; a write that failed outright was
 * already logged there by `orNone`.
 */
export const wroteOneRow = Effect.fn("wroteOneRow")(function* (
  event: string,
  write: Effect.Effect<number, UserPersistenceError>
) {
  const rowsTouched = yield* orNone(event, write);

  if (Option.isNone(rowsTouched)) {
    return "failed" satisfies RowWrite;
  }

  if (rowsTouched.value === 1) {
    return "one-row" satisfies RowWrite;
  }

  yield* reportError(
    event,
    UnexpectedRowCount.make({
      message: `expected 1 row, got ${String(rowsTouched.value)}`,
    })
  );

  return "other-count" satisfies RowWrite;
});

/**
 * Whether the write succeeded, once a failure's cause has been written to
 * Workers Logs under `event`. A failure is the caller's branch rather than an
 * error, because the avatar upload answers a failed put with an error of its
 * own.
 */
export const succeeded = (
  event: string,
  effect: Effect.Effect<unknown, UserPersistenceError>
): Effect.Effect<boolean> =>
  effect.pipe(
    Effect.as(true),
    Effect.catchTags({
      UserPersistenceError: (error) =>
        reportError(event, error.cause).pipe(Effect.as(false)),
    })
  );
