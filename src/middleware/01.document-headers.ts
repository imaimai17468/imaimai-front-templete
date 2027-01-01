import { defineMiddleware } from "void";
import { applyDocumentHeaders } from "@/shared/lib/document-headers";

export default defineMiddleware((c, next) => {
  const setDocumentHeaders = (): void => {
    applyDocumentHeaders(c.res, (name, value) => {
      c.header(name, value);
    });
  };

  return next().then(setDocumentHeaders);
});
