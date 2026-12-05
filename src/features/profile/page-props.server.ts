import { Option } from "effect";
import type { CurrentUser } from "@/data/user/read";
import type { UserWithEmail } from "@/domain/user";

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
