import { DateTime } from "effect";
import { index, integer, sqliteTable, text, uniqueIndex } from "void/schema-d1";

const nowUtc = () => DateTime.toDateUtc(DateTime.nowUnsafe());

const stampedAt = (column: "createdAt" | "updatedAt") =>
  integer(column, { mode: "timestamp_ms" }).$defaultFn(nowUtc);

// Better Auth's tables, under the table names, column names and column types
// Void's managed auth generates for its default models, so that auth can take
// these rows over without another migration.
export const userTable = sqliteTable("user", {
  // The bucket key of an avatar this app uploaded. `image` stays Better Auth's
  // column and holds whatever the social provider supplied, so the two never
  // overwrite each other and the served path is not frozen into a stored URL.
  avatarKey: text("avatarKey"),
  createdAt: stampedAt("createdAt").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("emailVerified", { mode: "boolean" })
    .notNull()
    .$defaultFn(() => false),
  id: text("id").primaryKey().notNull(),
  image: text("image"),
  name: text("name").notNull(),
  updatedAt: stampedAt("updatedAt").notNull(),
});

const ownerId = () =>
  text("userId")
    .notNull()
    .references(() => userTable.id, { onDelete: "cascade" });

export const sessionTable = sqliteTable(
  "session",
  {
    createdAt: stampedAt("createdAt").notNull(),
    expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey().notNull(),
    ipAddress: text("ipAddress"),
    token: text("token").notNull().unique(),
    updatedAt: stampedAt("updatedAt").notNull(),
    userAgent: text("userAgent"),
    userId: ownerId(),
  },
  (table) => [index("session_userId_idx").on(table.userId)]
);

export const accountTable = sqliteTable(
  "account",
  {
    accessToken: text("accessToken"),
    accessTokenExpiresAt: integer("accessTokenExpiresAt", {
      mode: "timestamp_ms",
    }),
    accountId: text("accountId").notNull(),
    createdAt: stampedAt("createdAt").notNull(),
    id: text("id").primaryKey().notNull(),
    idToken: text("idToken"),
    // better-auth が providerId "credential" の行に書くパスワードハッシュ。
    // その資格情報サインインが有効なのは dev ビルドだけ。
    password: text("password"),
    providerId: text("providerId").notNull(),
    refreshToken: text("refreshToken"),
    refreshTokenExpiresAt: integer("refreshTokenExpiresAt", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    updatedAt: stampedAt("updatedAt").notNull(),
    userId: ownerId(),
  },
  (table) => [
    index("account_userId_idx").on(table.userId),
    // Not in Void's generated schema. Without it, two OAuth callbacks for one
    // provider identity racing each other both insert, and every later sign-in
    // for that identity fails on the duplicate.
    uniqueIndex("account_providerId_accountId_uidx").on(
      table.providerId,
      table.accountId
    ),
  ]
);

export const verificationTable = sqliteTable(
  "verification",
  {
    createdAt: stampedAt("createdAt").notNull(),
    expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey().notNull(),
    identifier: text("identifier").notNull(),
    updatedAt: stampedAt("updatedAt").notNull(),
    value: text("value").notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);

// Better Auth の rateLimit モデル（`rateLimit.storage: "database"`）。
// `key` は `<IP>|<パス>`、`lastRequest` はミリ秒のエポック時刻。
export const rateLimitTable = sqliteTable("rateLimit", {
  count: integer("count").notNull(),
  id: text("id").primaryKey().notNull(),
  key: text("key").notNull().unique(),
  lastRequest: integer("lastRequest").notNull(),
});
