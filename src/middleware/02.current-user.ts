import { defineMiddleware } from "void";
import { shareCurrentUserThen } from "@/entities/user/gateway/read";
import type { UserWithEmail } from "@/entities/user/model/user";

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
