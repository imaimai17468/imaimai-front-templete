// @vitest-environment jsdom
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Option } from "effect";
import type { MemoryAuth } from "@/shared/infrastructure/auth/testing/auth-server";
import {
  connectBrowserTo,
  buildMemoryAuth,
} from "@/shared/infrastructure/auth/testing/auth-server";
import { DriverFailed } from "@/shared/testing/defect";
import { DEV_USER } from "./dev.ts";
import type { SignInClient } from "./sign-in.ts";
import { createSignIn } from "./sign-in.ts";

const client = {
  signInWithEmail: vi.fn<SignInClient["signInWithEmail"]>(),
  signUpWithEmail: vi.fn<SignInClient["signUpWithEmail"]>(),
  startGoogleSignIn: vi.fn<SignInClient["startGoogleSignIn"]>(),
};

const stubBuild = (dev: boolean, googleSignIn: Option.Option<string>) => {
  vi.stubEnv("DEV", dev);
  vi.stubEnv("VITE_GOOGLE_SIGN_IN", Option.getOrUndefined(googleSignIn));
};

/**
 * Both calls reject, which names the provider through the call count and needs
 * no response shape. `restoreMocks` leaves a plain `vi.fn`'s calls in place,
 * so the counts are cleared here rather than between tests.
 */
const pressSignIn = (dev: boolean, googleSignIn: Option.Option<string>) => {
  stubBuild(dev, googleSignIn);
  vi.clearAllMocks();
  client.signInWithEmail.mockRejectedValue(
    DriverFailed.make({ message: "unreachable in a test" })
  );
  client.startGoogleSignIn.mockRejectedValue(
    DriverFailed.make({ message: "unreachable in a test" })
  );

  return createSignIn(client)();
};

const providerCalls = () => ({
  email: client.signInWithEmail.mock.calls.length,
  google: client.startGoogleSignIn.mock.calls.length,
});

const importSignIn = () => import("./sign-in.ts");

/**
 * Better Auth's client keeps the `fetch` it found when it was created, so the
 * module is evaluated again after `fetch` was routed to `auth`.
 */
const loadSignInAgainst = (auth: MemoryAuth) =>
  Effect.gen(function* () {
    const browser = connectBrowserTo(auth);
    vi.spyOn(globalThis, "fetch").mockImplementation(browser.fetch);
    vi.resetModules();
    const { signIn } = yield* Effect.promise(importSignIn);

    return { browser, signIn };
  });

describe(createSignIn, () => {
  it.effect(
    "should sign in with the dev user's credentials when a dev build has not turned Google on",
    () =>
      Effect.gen(function* () {
        yield* Effect.promise(() => pressSignIn(true, Option.none()));

        expect(providerCalls()).toStrictEqual({ email: 1, google: 0 });
      })
  );

  it.effect(
    "should hand the sign-in to Google when a dev build sets VITE_GOOGLE_SIGN_IN",
    () =>
      Effect.gen(function* () {
        yield* Effect.promise(() => pressSignIn(true, Option.some("1")));

        expect(providerCalls()).toStrictEqual({ email: 0, google: 1 });
      })
  );

  it.effect(
    "should hand the sign-in to Google when the build is a production build",
    () =>
      Effect.gen(function* () {
        yield* Effect.promise(() => pressSignIn(false, Option.none()));

        expect(providerCalls()).toStrictEqual({ email: 0, google: 1 });
      })
  );

  it.effect(
    "should create the dev user when a dev build finds no account to sign in to",
    () =>
      Effect.gen(function* () {
        stubBuild(true, Option.none());
        vi.clearAllMocks();
        client.signInWithEmail.mockResolvedValue(
          Option.some({ message: Option.some("Invalid email or password") })
        );
        client.signUpWithEmail.mockResolvedValue(Option.none());

        const outcome = yield* Effect.promise(() => createSignIn(client)());

        expect({
          outcome,
          signUpCalls: client.signUpWithEmail.mock.calls,
        }).toStrictEqual({
          outcome: { kind: "signed-in" },
          signUpCalls: [[DEV_USER]],
        });
      })
  );
});

describe("signIn through Better Auth", () => {
  it.effect(
    "should leave the dev user signed in when a dev build presses sign-in for the first time",
    () =>
      Effect.gen(function* () {
        stubBuild(true, Option.none());
        const auth = buildMemoryAuth(true);
        const { browser, signIn } = yield* loadSignInAgainst(auth);
        const outcome = yield* Effect.promise(signIn);
        const cookie = browser.cookie();

        const session = yield* Effect.promise(() =>
          auth.api.getSession({ headers: new Headers({ cookie }) })
        );

        expect({
          email: Option.fromNullOr(session).pipe(
            Option.map(({ user }) => user.email)
          ),
          outcome,
        }).toStrictEqual({
          email: Option.some(DEV_USER.email),
          outcome: { kind: "signed-in" },
        });
      })
  );

  it.effect(
    "should be leaving for Google when a production build presses sign-in",
    () =>
      Effect.gen(function* () {
        stubBuild(false, Option.none());
        const { signIn } = yield* loadSignInAgainst(buildMemoryAuth(false));

        const outcome = yield* Effect.promise(signIn);

        expect(outcome).toStrictEqual({ kind: "redirecting" });
      })
  );
});
