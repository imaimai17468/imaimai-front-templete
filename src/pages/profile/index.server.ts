import { defineHandler } from "void";
import type { InferProps } from "void";
import { profilePageProps } from "@/features/profile/page-props.server.ts";
import {
  ProfileFormSchema,
  submitProfile,
} from "@/features/profile/save-profile.server.ts";

// Middleware has already read who is signed in for this request.
export const loader = defineHandler((c) =>
  profilePageProps(c.get("shared").currentUser, () => c.redirect("/login"))
);

export type Props = InferProps<typeof loader>;

// A plain-text 4xx is what Void hands the form as the failed action's message.
// Middleware read the header's user before this write and does not run again
// before the page is sent, so the saved arm shares the user read after it.
export const action = defineHandler.withValidator({
  body: ProfileFormSchema,
})((c, { body }) =>
  submitProfile(body, {
    failed: (message) => c.text(message, 422),
    saved: (currentUser) => {
      c.set("shared", { currentUser });
    },
  })
);
