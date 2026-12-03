import { defineMiddleware } from "void";
import { applyDocumentHeaders } from "@/shared/lib/document-headers";

export default defineMiddleware((c, next) =>
  next().then(() => {
    applyDocumentHeaders(c.res, (name, value) => {
      c.header(name, value);
    });
  })
);
