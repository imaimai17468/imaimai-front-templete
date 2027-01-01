import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Option } from "effect";
import type { RuntimeEnv } from "void/_env";
import { DriverFailed } from "@/shared/testing/defect";
import { capturedReports } from "@/shared/testing/error-reports";
import { withinRuntimeEnv } from "@/shared/testing/runtime-env";
import { validateStandard } from "@/shared/testing/standard-schema";
import {
  AvatarCleanup,
  AvatarCleanupJobSchema,
  AvatarRemovalJob,
  AvatarSettlementJob,
  ownAvatarKeys,
  settleKeyWrite,
  unreferencedKeys,
} from "./avatar-cleanup.server.ts";
import type {
  AvatarCleanupJob,
  SettledKeyWrite,
} from "./avatar-cleanup.server.ts";

const NEW_KEY = "user-1/avatars/123e4567-e89b-42d3-a456-426614174000.png";
const OLD_KEY = "user-1/avatar.jpg";
const THIRD_KEY = "user-1/avatars/0f8fad5b-d9cb-469f-a165-70867728950e.png";

describe(settleKeyWrite, () => {
  it.each([
    ["holds the new key", Option.some(Option.some(NEW_KEY)), "written"],
    [
      "holds the key read before",
      Option.some(Option.some(OLD_KEY)),
      "not-written",
    ],
    ["holds a third key", Option.some(Option.some(THIRD_KEY)), "neither-held"],
    ["holds no key", Option.some(Option.none()), "neither-held"],
    ["is gone", Option.none(), "neither-held"],
  ] satisfies [
    string,
    Option.Option<Option.Option<string>>,
    SettledKeyWrite,
  ][])("should settle the write when the row %s", (_label, row, expected) => {
    expect(settleKeyWrite(row, NEW_KEY, Option.some(OLD_KEY))).toBe(expected);
  });

  it("should settle the write as missed when the row still holds no key, as read before", () => {
    expect(
      settleKeyWrite(Option.some(Option.none()), NEW_KEY, Option.none())
    ).toBe("not-written");
  });
});

describe(unreferencedKeys, () => {
  it.each([
    ["written", Option.some(OLD_KEY), [OLD_KEY]],
    ["written", Option.none(), []],
    ["not-written", Option.some(OLD_KEY), [NEW_KEY]],
    ["neither-held", Option.some(OLD_KEY), [NEW_KEY, OLD_KEY]],
    ["neither-held", Option.none(), [NEW_KEY]],
  ] satisfies [SettledKeyWrite, Option.Option<string>, string[]][])(
    "should leave the objects the row does not reference when the write settled as %s",
    (settled, previousKey, expected) => {
      expect(unreferencedKeys(settled, NEW_KEY, previousKey)).toStrictEqual(
        expected
      );
    }
  );
});

describe(ownAvatarKeys, () => {
  it.effect(
    "should keep the user's own keys and report each other one when the keys name another owner's object",
    () =>
      Effect.gen(function* () {
        const own = yield* ownAvatarKeys("cleanup.event", "user-1", [
          NEW_KEY,
          "user-2/avatar.png",
          OLD_KEY,
        ]);

        const reported = yield* capturedReports;

        expect({ own, reported }).toStrictEqual({
          own: [NEW_KEY, OLD_KEY],
          reported: [
            {
              event: "cleanup.event",
              message: "user-2/avatar.png does not belong to user-1",
              name: "AvatarKeyNotOwned",
              operations: [],
            },
          ],
        });
      })
  );
});

const settlement = AvatarSettlementJob.make({
  key: NEW_KEY,
  previousKey: Option.none(),
  userId: "user-1",
});

type Create = (options: {
  readonly params: typeof AvatarCleanupJobSchema.Encoded;
}) => Promise<void>;

const scheduleWith = (env: RuntimeEnv, job: AvatarCleanupJob = settlement) =>
  withinRuntimeEnv(env)(
    Effect.gen(function* () {
      const cleanup = yield* AvatarCleanup;

      return yield* cleanup.schedule(job);
    }).pipe(
      Effect.provide(AvatarCleanup.layer),
      Effect.as("started"),
      Effect.catchTag("AvatarCleanupNotStarted", () =>
        Effect.succeed("not started")
      )
    )
  );

describe("AvatarCleanup.layer", () => {
  it.effect.each([
    ["a removal", AvatarRemovalJob.make({ key: OLD_KEY, userId: "user-1" })],
    ["a settlement", settlement],
  ] satisfies [string, AvatarCleanupJob][])(
    "should start an instance whose params the Workflow decodes back into the job when the job is %s",
    ([_label, job]) =>
      Effect.gen(function* () {
        const create = vi.fn<Create>().mockResolvedValue();

        const outcome = yield* scheduleWith(
          { WORKFLOW_AVATAR_CLEANUP: { create } },
          job
        );

        const decoded = yield* Effect.all(
          create.mock.calls.map(([{ params }]) =>
            Effect.promise(() =>
              validateStandard(AvatarCleanupJobSchema, params)
            )
          )
        );

        expect({ decoded, outcome }).toStrictEqual({
          decoded: [{ value: job }],
          outcome: "started",
        });
      })
  );

  it.effect.each([
    ["the binding is missing", {}],
    [
      "Cloudflare refuses the instance",
      {
        WORKFLOW_AVATAR_CLEANUP: {
          create: vi
            .fn<Create>()
            .mockRejectedValue(DriverFailed.make({ message: "create failed" })),
        },
      },
    ],
  ] satisfies [string, RuntimeEnv][])(
    "should fail with AvatarCleanupNotStarted when %s",
    ([_label, env]) =>
      Effect.gen(function* () {
        const outcome = yield* scheduleWith(env);

        expect(outcome).toBe("not started");
      })
  );
});
