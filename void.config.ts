import { defineConfig } from "void/config";

export default defineConfig({
  cloudflare: { name: "my-project" },
  // A read must see every write committed before it, which a lagging
  // replica does not, and omitting the option keeps replication as it was.
  database: { readReplication: false },
  head: {
    htmlAttrs: { lang: "ja" },
    link: [{ href: "/favicon.svg", rel: "icon", type: "image/svg+xml" }],
    meta: [
      { charset: "utf-8" },
      { content: "width=device-width, initial-scale=1", name: "viewport" },
      {
        content:
          "Void Pages を Cloudflare Workers で動かすフルスタックテンプレート。Void の認証と D1 と R2 を配線済み。",
        name: "description",
      },
    ],
    title: "imaimai-front-templete",
  },
  routing: { typedRoutes: true },
  sourceDir: "src",
  worker: {
    compatibility_date: "2026-07-15",
    compatibility_flags: ["nodejs_compat"],
  },
});
