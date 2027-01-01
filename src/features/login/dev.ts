import { Effect, Option, Predicate, Schema } from "effect";
import type { AuthClientFailure } from "@/shared/infrastructure/auth/client";
import type { SignInOutcome } from "./outcome.ts";

/** The account a dev build signs in as, so a local session needs no Google credentials. */
export interface DevUser {
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

export const DEV_USER: DevUser = {
  email: "dev@example.com",
  name: "Dev User",
  password: "dev-password",
};

export interface DevSignInDeps {
  readonly signIn: (user: DevUser) => Promise<Option.Option<AuthClientFailure>>;
  readonly signUp: (user: DevUser) => Promise<Option.Option<AuthClientFailure>>;
}

/** A rejection from the auth client, which carries no `failed` message of its own. */
class DevSignInThrew extends Schema.TaggedError<
  DevSignInThrew,
  { readonly brand: unique symbol }
>()("DevSignInThrew", { cause: Schema.Defect() }) {}

const RECOVERY =
  "Restart bun run dev, which applies the D1 migrations. If that does not help, reset the local D1.";

const SIGN_UP_FALLBACK_MESSAGE = "sign-up failed";

const attempt = (run: () => Promise<Option.Option<AuthClientFailure>>) =>
  Effect.tryPromise({
    catch: (cause) => DevSignInThrew.make({ cause }),
    try: run,
  });

/**
 * The first sign-in doubles as the check for whether the dev user exists, so
 * its failure only selects the sign-up and its message is never reported.
 */
export const createDevSignIn =
  ({ signIn, signUp }: DevSignInDeps) =>
  (user: DevUser): Promise<SignInOutcome> =>
    Effect.runPromise(
      Effect.gen(function* () {
        const signInFailure = yield* attempt(() => signIn(user));

        if (Option.isNone(signInFailure)) {
          return { kind: "signed-in" } satisfies SignInOutcome;
        }

        const signUpFailure = yield* attempt(() => signUp(user));

        if (Option.isSome(signUpFailure)) {
          const reported = Option.getOrElse(
            signUpFailure.value.message,
            () => SIGN_UP_FALLBACK_MESSAGE
          );

          return {
            kind: "failed",
            message: `${reported} ${RECOVERY}`,
          } satisfies SignInOutcome;
        }

        return { kind: "signed-in" } satisfies SignInOutcome;
      }).pipe(
        Effect.catchTag("DevSignInThrew", (error) =>
          Effect.succeed({
            kind: "failed",
            message: Option.liftPredicate(error.cause, Predicate.isError).pipe(
              Option.map((thrown) => thrown.message),
              Option.getOrElse(() => RECOVERY)
            ),
          } satisfies SignInOutcome)
        )
      )
    );
