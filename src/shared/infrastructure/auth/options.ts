import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { Option, Schema } from "effect";
import type { VoidAuthConfigContext } from "void/auth";

export interface GoogleCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

const GoogleEnvSchema = Schema.Struct({
  GOOGLE_CLIENT_ID: Schema.String,
  GOOGLE_CLIENT_SECRET: Schema.String,
});

const decodeGoogleEnv = Schema.decodeUnknownOption(GoogleEnvSchema);

const NO_GOOGLE_CREDENTIALS: GoogleCredentials = {
  clientId: "",
  clientSecret: "",
};

/**
 * The Google credentials in `env`. `void prepare` builds the auth schema from
 * these options outside the Worker, where `env` holds only the local dotenv
 * values and may lack them, and the schema does not depend on them, so an
 * absent pair reads as empty. env.ts declares both, which is what reports one
 * missing from a deployed Worker.
 */
export const googleCredentialsFrom = (
  env: VoidAuthConfigContext["env"]
): GoogleCredentials =>
  decodeGoogleEnv(env).pipe(
    Option.match({
      onNone: () => NO_GOOGLE_CREDENTIALS,
      onSome: ({ GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET }) => ({
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
      }),
    })
  );

export interface AuthOptionsInput {
  readonly google: GoogleCredentials;
  readonly isDevBuild: boolean;
}

/**
 * Two OAuth callbacks for one provider identity that race each other would
 * both insert an `account` row without this index, and every later sign-in
 * for that identity would then fail on the duplicate. A plugin schema is where
 * Better Auth takes a table index from, so Void's generated schema carries it.
 */
const accountIdentityIndex = {
  id: "account-identity-index",
  schema: {
    account: {
      fields: {},
      indexes: [{ fields: ["providerId", "accountId"], unique: true }],
    },
  },
} satisfies BetterAuthPlugin;

/**
 * The options this app sets on top of the database and secret its host
 * supplies. Every option here that better-auth would otherwise infer from
 * NODE_ENV is pinned, because NODE_ENV is not a Worker binding: it is absent
 * from the `process.env` a deployed Worker populates, so better-auth's
 * production defaults never switch on there.
 */
export const authOptions = ({ google, isDevBuild }: AuthOptionsInput) =>
  ({
    advanced: {
      // Cloudflare sets `cf-connecting-ip` to the one address that connected
      // to its edge. better-auth's default `x-forwarded-for` keeps whatever
      // the client sent with Cloudflare's hop appended, and better-auth
      // resolves no IP from a multi-value header, so every such client would
      // share one rate-limit bucket. The same address fills
      // `session.ipAddress`.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // better-auth falls back to NODE_ENV to decide the session cookie's
      // Secure flag when neither this option nor `baseURL` is set. The dev arm
      // stays false because `bun run dev` serves plain http through portless.
      useSecureCookies: !isDevBuild,
    },
    // The profile action is the one way to write a name, because it holds the
    // length limit Better Auth's own update-user endpoint does not.
    disabledPaths: ["/update-user"],
    // 本番ビルドでは Vite が `import.meta.env.DEV` を false に畳むので、
    // /api/auth/sign-in/email は EMAIL_PASSWORD_DISABLED を、
    // /api/auth/sign-up/email は EMAIL_PASSWORD_SIGN_UP_DISABLED を返す。
    emailAndPassword: { autoSignIn: true, enabled: isDevBuild },
    plugins: [accountIdentityIndex],
    // `storage: "database"` counts in the `rateLimit` table, which every
    // isolate reaches, where the default in-memory store counts only the
    // requests the one isolate holding it happens to receive.
    rateLimit: { enabled: true, storage: "database" },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    socialProviders: {
      google: {
        clientId: google.clientId,
        clientSecret: google.clientSecret,
      },
    },
    // `image` stays Better Auth's column and holds whatever the social provider
    // supplied, and `avatarKey` names an object this app uploaded, so the two
    // never overwrite each other. `input: false` keeps a sign-up from setting it.
    user: {
      additionalFields: {
        avatarKey: { input: false, required: false, type: "string" },
      },
    },
  }) satisfies BetterAuthOptions;
