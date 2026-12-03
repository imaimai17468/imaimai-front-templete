import { defineHandler } from "void";
import type { InferProps } from "void";

// Better Auth sends a failed Google sign-in back to the `errorCallbackURL`
// with the failure's code in `error`.
export const loader = defineHandler((c) => ({
  signInFailed: c.req.query("error") !== undefined,
}));

export type Props = InferProps<typeof loader>;
