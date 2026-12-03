import { Context, Effect, flow, Layer, Option, Schema, String } from "effect";
import { avatarUrlForKey } from "@/entities/user/gateway/avatar-url";
import { httpsUrl } from "@/entities/user/gateway/https-url";
import { UserWithEmailSchema } from "@/entities/user/model/user";
import type { UserWithEmail } from "@/entities/user/model/user";
import { makeRunHandler } from "@/shared/gateway/runtime";
import { CurrentSession } from "@/shared/lib/auth/session/current-session";
import { dieOnPersistenceError, readUserRow } from "./persistence.ts";
import type { UserPersistenceError } from "./persistence.ts";

/**
 * Turns a row's `DateTime.Utc` instants into the ISO-8601 strings of
 * `UserWithEmail`, and dies when a field fails its check, such as an email the
 * session carried that is not an address.
 */
const encodeUserWithEmail = flow(
  Schema.encodeEffect(UserWithEmailSchema),
  Effect.orDie
);

/**
 * A `user` row as this gateway reads it.
 *
 * Decoding is what turns D1's `Date` columns into `DateTime.Utc` and its
 * nullable columns into `Option`, so neither conversion is written by hand.
 * `image` is Better Auth's column, holding whatever the social provider
 * supplied, and `avatarKey` names an object this app uploaded.
 */
const ProfileRowSchema = Schema.Struct({
  avatarKey: Schema.OptionFromNullOr(Schema.String),
  createdAt: Schema.DateTimeUtcFromDate,
  id: Schema.String,
  image: Schema.OptionFromNullOr(Schema.String),
  name: Schema.String,
  updatedAt: Schema.DateTimeUtcFromDate,
});

export type ProfileRow = typeof ProfileRowSchema.Type;

const decodeProfileRow = flow(
  Schema.decodeEffect(ProfileRowSchema),
  Effect.orDie
);

/**
 * The profile row a caller's own id addresses.
 *
 * A service rather than a direct query so a test provides a row without a D1
 * binding, which is what keeps the authorization check below the only thing
 * under test.
 */
export class UserProfiles extends Context.Service<
  UserProfiles,
  {
    readonly findProfile: (
      userId: string
    ) => Effect.Effect<Option.Option<ProfileRow>, UserPersistenceError>;
  }
>()("my-app/entities/user/gateway/read/UserProfiles") {
  static readonly layer = Layer.succeed(
    UserProfiles,
    UserProfiles.of({
      findProfile: (userId) =>
        readUserRow(userId).pipe(
          Effect.flatMap(
            flow(Option.map(decodeProfileRow), Effect.transposeOption)
          )
        ),
    })
  );
}

/**
 * The authorization boundary between a caller and the user's own profile row.
 *
 * Its dependencies are services rather than arguments, so a test provides a
 * layer instead of a session cookie and a D1 binding, and so the check itself
 * stays the only thing under test.
 */
export class CurrentUserReader extends Context.Service<
  CurrentUserReader,
  {
    readonly read: Effect.Effect<
      Option.Option<UserWithEmail>,
      UserPersistenceError
    >;
  }
>()("my-app/entities/user/gateway/read/CurrentUserReader") {
  static readonly layerNoDeps = Layer.effect(
    CurrentUserReader,
    Effect.gen(function* () {
      const currentSession = yield* CurrentSession;
      const profiles = yield* UserProfiles;

      const read = Effect.gen(function* () {
        const caller = yield* currentSession.read;
        if (Option.isNone(caller)) {
          return Option.none();
        }
        const profile = yield* profiles.findProfile(caller.value.id);
        if (Option.isNone(profile)) {
          return Option.none();
        }
        const row = profile.value;
        const user = yield* encodeUserWithEmail({
          // An avatar this app uploaded wins over the social provider's
          // image, because the provider's URL is frozen at signup while the
          // key addresses whatever the user last uploaded. That column
          // holds a value this app did not build, so it leaves here only as
          // an https URL.
          avatarUrl: row.avatarKey.pipe(
            Option.map(avatarUrlForKey),
            Option.orElse(() => row.image.pipe(Option.flatMap(httpsUrl)))
          ),
          createdAt: row.createdAt,
          email: caller.value.email,
          id: row.id,
          name: Option.some(row.name),
          updatedAt: row.updatedAt,
        });
        return Option.some(user);
      });

      return CurrentUserReader.of({ read });
    })
  );

  static readonly layer = CurrentUserReader.layerNoDeps.pipe(
    Layer.provide(CurrentSession.layer),
    Layer.provide(UserProfiles.layer)
  );
}

/**
 * The reader's result with its error channel discharged.
 *
 * A row the caller owns either loads or it does not; a D1 failure has no
 * user-facing branch here, so it becomes a defect, which the handler's runtime
 * logs and answers with a fixed message.
 */
export const readCurrentUser: Effect.Effect<
  Option.Option<UserWithEmail>,
  never,
  CurrentUserReader
> = Effect.gen(function* () {
  const reader = yield* CurrentUserReader;
  return yield* reader.read;
}).pipe(Effect.catchTags(dieOnPersistenceError));

const runCurrentUserHandler = makeRunHandler(CurrentUserReader.layer);

// A page's props cross to the browser as data alone, where an `Option` would
// arrive as a plain object without its methods, so a page receives nobody as
// `null`.
export const currentUserOrNull = (user: Option.Option<UserWithEmail>) =>
  Option.getOrNull(user);

/** The caller as a page receives them: their profile, or nobody. */
export type CurrentUser = ReturnType<typeof currentUserOrNull>;

/**
 * The profile page's props for `currentUser`, or what `signedOut` answers
 * when nobody is signed in.
 */
export const profilePageProps = <SignedOut>(
  currentUser: CurrentUser,
  signedOut: () => SignedOut
): { readonly user: UserWithEmail } | SignedOut =>
  Option.match(Option.fromNullishOr(currentUser), {
    onNone: signedOut,
    onSome: (user) => ({ user }),
  });

// An API route renders no header, so it has no use for who is signed in.
const API_PATH_PREFIX = "/api/";

/**
 * Hands the caller to `share` before `next` runs, so the page `next` renders
 * can read who is signed in. A request for an API route skips the read.
 */
export const shareCurrentUserThen = (
  path: string,
  share: (currentUser: CurrentUser) => void,
  next: () => Promise<void>
): Promise<void> => {
  if (String.startsWith(API_PATH_PREFIX)(path)) {
    return next();
  }
  return runCurrentUserHandler(
    readCurrentUser.pipe(
      Effect.map(currentUserOrNull),
      Effect.tap((currentUser) =>
        Effect.sync(() => {
          share(currentUser);
        })
      ),
      Effect.andThen(Effect.promise(next))
    )
  );
};
