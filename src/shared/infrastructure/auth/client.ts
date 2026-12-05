import { Option } from "effect";
import { createAuthClient } from "void/client";

// Built here rather than taken from `void/client`'s ready-made `auth`, so the
// client is created when this module is, against the `fetch` in place then.
const authClient = createAuthClient();

/** A failure the auth client reported, and the message it did or did not carry. */
export interface AuthClientFailure {
  readonly message: Option.Option<string>;
}

type AuthClientError = Awaited<ReturnType<typeof authClient.signOut>>["error"];

const reportedFailure = (
  error: AuthClientError
): Option.Option<AuthClientFailure> =>
  Option.fromNullOr(error).pipe(
    Option.map(({ message }) => ({ message: Option.fromUndefinedOr(message) }))
  );

export const signInWithEmail = (credentials: {
  readonly email: string;
  readonly password: string;
}) =>
  authClient.signIn
    .email(credentials)
    .then(({ error }) => reportedFailure(error));

// サインインと同じ形で別のエンドポイントを叩く。メソッドを引数にして 1 本に
// すると、呼び出し側からどちらを叩いているかが消える。
// fallow-ignore-next-line code-duplication
export const signUpWithEmail = (account: {
  readonly email: string;
  readonly name: string;
  readonly password: string;
}) =>
  authClient.signUp.email(account).then(({ error }) => reportedFailure(error));

export const startGoogleSignIn = () =>
  authClient.signIn
    .social({
      callbackURL: "/",
      errorCallbackURL: "/login",
      provider: "google",
    })
    .then(({ error }) => reportedFailure(error));

export const endSession = () => authClient.signOut();
