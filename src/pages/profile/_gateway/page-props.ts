import { Option } from "effect";
import type { UserWithEmail } from "@/entities/user/user";
import type { CurrentUser } from "@/gateway/user/read";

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
