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
    ],
  },
  routing: { typedRoutes: true },
  sourceDir: "src",
  worker: {
    compatibility_date: "2026-07-15",
    compatibility_flags: ["nodejs_compat"],
  },
});
