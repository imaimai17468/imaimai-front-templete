import { defineEnv, string } from "void/env";

export default defineEnv({
  GOOGLE_CLIENT_ID: string(),
  GOOGLE_CLIENT_SECRET: string(),
});
