import { defineMiddleware } from "void";
import { siteHead } from "@/features/site-metadata/site-head";

// A page's own `head()` overrides these tag by tag.
export default defineMiddleware((c, next) => {
  c.set("headDefaults", siteHead(c.req.path));

  return next();
});
