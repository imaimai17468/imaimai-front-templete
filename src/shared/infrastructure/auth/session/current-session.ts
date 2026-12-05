import { Context, Effect, Layer, Option } from "effect";
import { getSession } from "void/auth";
import type { Caller } from "./caller.ts";
import { pickCaller, pickUser } from "./caller.ts";

// Void's auth middleware has already read the request's session cookie, and
// `getSession` answers what it read for the request being handled.
const readCaller = (): Option.Option<Caller> =>
  Option.fromNullishOr(getSession()).pipe(pickUser, pickCaller);

/**
 * The caller's session, as a service.
 *
 * Reading it is an Effect so an authorization check can be driven from a test
 * layer without a session cookie, and so the check itself stays the only thing
 * under test. `None` is the signed-out request.
 */
export class CurrentSession extends Context.Service<
  CurrentSession,
  { readonly read: Effect.Effect<Option.Option<Caller>> }
>()(
  "my-app/shared/infrastructure/auth/session/current-session/CurrentSession"
) {
  static readonly layer = Layer.succeed(
    CurrentSession,
    CurrentSession.of({ read: Effect.sync(readCaller) })
  );
}
