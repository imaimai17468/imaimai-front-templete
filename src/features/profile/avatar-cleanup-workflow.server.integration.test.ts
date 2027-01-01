// @vitest-environment node

import { expect, layer, vi } from "@effect/vitest";
import type { WorkflowStepConfig } from "cloudflare:workers";
import { Effect, Layer, Option } from "effect";
import { AvatarBucket } from "@/data/user/avatar/bucket";
import { insertUser } from "@/data/user/testing/users";
import { DriverFailed } from "@/shared/testing/defect";
import { LocalBindings } from "@/shared/testing/local-bindings";
import { runAvatarCleanup } from "./avatar-cleanup-workflow.server.ts";
import {
  AvatarRemovalJob,
  AvatarSettlementJob,
} from "./avatar-cleanup.server.ts";

const AVATAR_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

type StepDo = (
  name: string,
  config: WorkflowStepConfig,
  callback: () => Promise<readonly string[]>
) => Promise<readonly string[]>;

type StepSleep = (name: string, duration: number) => Promise<void>;

/** Cloudflare's steps with no retry and no wait, running each callback once. */
const onceSteps = (sleep: StepSleep) => ({
  do: vi.fn<StepDo>((_name, _config, callback) => callback()),
  sleep,
});

const avatarKey = (userId: string) =>
  `${userId}/avatars/123e4567-e89b-42d3-a456-426614174000.png`;

const stored = (key: string) =>
  AvatarBucket.pipe(
    Effect.flatMap((bucket) => bucket.get(key)),
    Effect.map(Option.isSome)
  );

layer(Layer.mergeAll(LocalBindings.layer, AvatarBucket.layer), {
  timeout: 30_000,
})("runAvatarCleanup against a local D1 and R2", (it) => {
  it.effect(
    "should delete the object from the bucket and answer its key when a removal job runs",
    () =>
      Effect.gen(function* () {
        const { within } = yield* LocalBindings;
        const bucket = yield* AvatarBucket;
        const key = avatarKey("removed-user");
        yield* within(bucket.put(key, AVATAR_BYTES.buffer, "image/png"));

        const removed = yield* within(
          Effect.promise(() =>
            runAvatarCleanup(
              AvatarRemovalJob.make({
                key,
                userId: "removed-user",
              }),
              onceSteps(vi.fn<StepSleep>().mockResolvedValue())
            )
          )
        );

        const kept = yield* within(stored(key));

        expect({ kept, removed }).toStrictEqual({
          kept: false,
          removed: [key],
        });
      })
  );

  it.effect(
    "should delete the object the row does not hold when a settlement reads the row",
    () =>
      Effect.gen(function* () {
        const { within } = yield* LocalBindings;
        const bucket = yield* AvatarBucket;
        const key = avatarKey("settled-user");
        yield* within(insertUser("settled-user"));
        yield* within(bucket.put(key, AVATAR_BYTES.buffer, "image/png"));

        yield* within(
          Effect.promise(() =>
            runAvatarCleanup(
              AvatarSettlementJob.make({
                key,
                previousKey: Option.none(),
                userId: "settled-user",
              }),
              onceSteps(vi.fn<StepSleep>().mockResolvedValue())
            )
          )
        );
        const kept = yield* within(stored(key));

        expect(kept).toBe(false);
      })
  );

  it.effect(
    "should reject with the step's own error when a step fails on every attempt",
    () =>
      Effect.gen(function* () {
        const { within } = yield* LocalBindings;

        const outcome = yield* within(
          Effect.tryPromise(() =>
            runAvatarCleanup(
              AvatarSettlementJob.make({
                key: avatarKey("failing-user"),
                previousKey: Option.none(),
                userId: "failing-user",
              }),
              onceSteps(
                vi
                  .fn<StepSleep>()
                  .mockRejectedValue(DriverFailed.make({ message: "down" }))
              )
            )
          ).pipe(
            Effect.as("resolved"),
            Effect.catch((error) => Effect.succeed(error.cause))
          )
        );

        expect(outcome).toStrictEqual(DriverFailed.make({ message: "down" }));
      })
  );
});
