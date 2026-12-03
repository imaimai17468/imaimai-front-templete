import { defineMiddleware } from "void";
import type { UserWithEmail } from "@/shared/entities/user/user";
import { shareCurrentUserThen } from "@/shared/gateway/user/read";

declare module "void" {
  interface CloudContextVariables {
    shared: { readonly currentUser: UserWithEmail | null };
  }
}

// Every page renders the header, which shows who is signed in, so the current
// user is read once here and reaches each page as shared data.
export default defineMiddleware((c, next) =>
  shareCurrentUserThen(
    c.req.path,
    (currentUser) => {
      c.set("shared", { currentUser });
    },
    next
  )
);
