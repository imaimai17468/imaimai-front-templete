import { describe, expect, it } from "vite-plus/test";
import authConfig from "./auth.ts";

const configured = authConfig({
  defaults: { secret: "void-default-secret" },
  dialect: "sqlite",
  env: {
    GOOGLE_CLIENT_ID: "google-id",
    GOOGLE_CLIENT_SECRET: "google-secret",
  },
  request: new Request("http://localhost/api/auth"),
});

describe("the auth config Void loads", () => {
  it("should keep what Void supplies and add the Google credentials from env when Void builds auth", () => {
    expect({
      google: configured.socialProviders.google,
      secret: configured.secret,
    }).toStrictEqual({
      google: { clientId: "google-id", clientSecret: "google-secret" },
      secret: "void-default-secret",
    });
  });

  it("should allow the dev user's email sign-in when the build is a dev build", () => {
    expect(configured.emailAndPassword.enabled).toBe(import.meta.env.DEV);
  });
});
