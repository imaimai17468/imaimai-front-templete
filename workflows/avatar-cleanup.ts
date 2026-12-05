import { defineWorkflow } from "void/workflows";
import { runAvatarCleanup } from "@/features/profile/avatar-cleanup-workflow.server.ts";
import { AvatarCleanupJobSchema } from "@/features/profile/avatar-cleanup.server.ts";

export default defineWorkflow({
  params: AvatarCleanupJobSchema,
  run: async ({ payload }, step) => await runAvatarCleanup(payload, step),
});
