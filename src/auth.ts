import { defineAuth } from "void/auth";
import {
  authOptions,
  googleCredentialsFrom,
} from "@/shared/infrastructure/auth/options";

// `google` stays out of `auth.providers` in void.config.ts, because Void would
// then read its credentials from `AUTH_GOOGLE_*`, and the deployed Worker holds
// them as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
export default defineAuth(({ defaults, env }) => ({
  ...defaults,
  ...authOptions({
    google: googleCredentialsFrom(env),
    isDevBuild: import.meta.env.DEV,
  }),
}));
