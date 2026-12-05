import { defineHandler } from "void";
import { serveAvatar } from "@/data/user/avatar/read";

// Void answers a HEAD with this handler too, and drops the body for it.
export const GET = defineHandler((c) => serveAvatar(c.req.raw));
