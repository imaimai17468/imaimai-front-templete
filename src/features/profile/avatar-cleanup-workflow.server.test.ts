import { describe, expect, it, vi } from "@effect/vitest";
import type { WorkflowStepConfig } from "cloudflare:workers";
import { Duration, Effect, Layer, Option } from "effect";
import { AvatarBucket } from "@/data/user/avatar/bucket";
import { UserPersistenceError } from "@/data/user/persistence";
import { reportError } from "@/shared/infrastructure/report-error";
import { DriverFailed } from "@/shared/testing/defect";
import { capturedReports } from "@/shared/testing/error-reports";
import {
  CleanupSteps,
  cleanUpAvatar,
} from "./avatar-cleanup-workflow.server.ts";
import {
  AvatarRemovalJob,
  AvatarSettlementJob,
} from "./avatar-cleanup.server.ts";
import type { AvatarCleanupJob } from "./avatar-cleanup.server.ts";
import { UserAvatarKeys } from "./avatar-update.server.ts";

const NEW_KEY = "user-1/avatars/123e4567-e89b-42d3-a456-426614174000.png";
const OLD_KEY = "user-1/avatar.jpg";
const THIRD_KEY = "user-1/avatars/0f8fad5b-d9cb-469f-a165-70867728950e.png";

const persistenceFailure = (message: string) =>
  Effect.fail(
    UserPersistenceError.make({ cause: DriverFailed.make({ message }) })
  );

/**
 * Steps that record each step and each sleep, and run a step's attempt again
 * while it fails, as Cloudflare does within a step's retries.
 */
const makeSteps = () => {
  const log: string[] = [];

  const steps = CleanupSteps.of({
    do: (name, attempt) =>
      Effect.sync(() => {
        log.push(`do ${name}`);
      }).pipe(
        Effect.andThen(attempt.pipe(Effect.retry({ times: 2 }))),
        Effect.orDie
      ),
    sleep: (name, duration) =>
      Effect.sync(() => {
        log.push(`sleep ${name} ${String(Duration.toMillis(duration))}`);
      }),
  });

  return { log, steps };
};

const makeFakes = (stepsLayer?: Layer.Layer<CleanupSteps>) => {
  const { log, steps } = makeSteps();
  const remove = vi.fn<AvatarBucket["Service"]["remove"]>();
  const find = vi.fn<UserAvatarKeys["Service"]["find"]>();
  remove.mockReturnValue(Effect.void);
  find.mockReturnValue(Effect.succeedSome(Option.some(NEW_KEY)));

  const run = (job: AvatarCleanupJob) =>
    cleanUpAvatar(job).pipe(
      Effect.provide(
        Layer.mergeAll(
          stepsLayer ?? Layer.succeed(CleanupSteps, steps),
          Layer.succeed(
            AvatarBucket,
            AvatarBucket.of({
              get: vi.fn<AvatarBucket["Service"]["get"]>(),
              put: vi.fn<AvatarBucket["Service"]["put"]>(),
              remove,
            })
          ),
          Layer.succeed(
            UserAvatarKeys,
            UserAvatarKeys.of({
              find,
              set: vi.fn<UserAvatarKeys["Service"]["set"]>(),
            })
          )
        )
      )
    );

  return { find, log, remove, run };
};

const settlement = AvatarSettlementJob.make({
  key: NEW_KEY,
  previousKey: Option.some(OLD_KEY),
  userId: "user-1",
});

describe(cleanUpAvatar, () => {
  it.effect(
    "should remove the object in one step when the job is a removal",
    () =>
      Effect.gen(function* () {
        const { log, remove, run } = makeFakes();

        const removed = yield* run(
          AvatarRemovalJob.make({ key: OLD_KEY, userId: "user-1" })
        );

        expect({ log, removeCalls: remove.mock.calls, removed }).toStrictEqual({
          log: [`do remove ${OLD_KEY}`],
          removeCalls: [[OLD_KEY]],
          removed: [OLD_KEY],
        });
      })
  );

  it.effect(
    "should refuse and report the key when the job names another user's object",
    () =>
      Effect.gen(function* () {
        const { log, remove, run } = makeFakes();

        const removed = yield* run(
          AvatarRemovalJob.make({ key: "user-2/avatar.png", userId: "user-1" })
        );

        const reported = yield* capturedReports;

        expect({
          log,
          removeCalls: remove.mock.calls,
          removed,
          reported,
        }).toStrictEqual({
          log: [],
          removeCalls: [],
          removed: [],
          reported: [
            {
              event: "avatarCleanup.remove",
              message: "user-2/avatar.png does not belong to user-1",
              name: "AvatarKeyNotOwned",
              operations: ["cleanUpAvatar"],
            },
          ],
        });
      })
  );

  it.effect.each([
    ["holds the new key", Option.some(Option.some(NEW_KEY)), [OLD_KEY]],
    [
      "still holds the previous key",
      Option.some(Option.some(OLD_KEY)),
      [NEW_KEY],
    ],
    [
      "holds a third key",
      Option.some(Option.some(THIRD_KEY)),
      [NEW_KEY, OLD_KEY],
    ],
    ["is gone", Option.none(), [NEW_KEY, OLD_KEY]],
  ] satisfies [string, Option.Option<Option.Option<string>>, string[]][])(
    "should wait, read the row, and remove what it does not hold when the row %s",
    ([_label, row, removed]) =>
      Effect.gen(function* () {
        const { find, log, remove, run } = makeFakes();
        find.mockReturnValue(Effect.succeed(row));

        const answered = yield* run(settlement);

        expect({
          answered,
          findCalls: find.mock.calls,
          log,
          removeCalls: remove.mock.calls,
        }).toStrictEqual({
          answered: removed,
          findCalls: [["user-1"]],
          log: [
            "sleep wait for the key write 60000",
            "do read the row",
            ...removed.map((key) => `do remove ${key}`),
          ],
          removeCalls: removed.map((key) => [key]),
        });
      })
  );

  it.effect(
    "should report a failed removal and ask the store again when the step retries it",
    () =>
      Effect.gen(function* () {
        const { remove, run } = makeFakes();
        remove
          .mockReturnValueOnce(persistenceFailure("R2 delete failed"))
          .mockReturnValue(Effect.void);

        yield* run(AvatarRemovalJob.make({ key: OLD_KEY, userId: "user-1" }));
        const reported = yield* capturedReports;

        expect({ removeCalls: remove.mock.calls, reported }).toStrictEqual({
          removeCalls: [[OLD_KEY], [OLD_KEY]],
          reported: [
            {
              event: "avatarCleanup.remove",
              message: "R2 delete failed",
              name: "DriverFailed",
              operations: ["cleanUpAvatar"],
            },
          ],
        });
      })
  );

  it.effect(
    "should report a failed read and ask the row again when the step retries it",
    () =>
      Effect.gen(function* () {
        const { find, remove, run } = makeFakes();
        find
          .mockReturnValueOnce(persistenceFailure("D1 read failed"))
          .mockReturnValue(Effect.succeedSome(Option.some(NEW_KEY)));

        yield* run(settlement);
        const reported = yield* capturedReports;

        expect({
          findCalls: find.mock.calls.length,
          removeCalls: remove.mock.calls,
          reported,
        }).toStrictEqual({
          findCalls: 2,
          removeCalls: [[OLD_KEY]],
          reported: [
            {
              event: "avatarCleanup.readRow",
              message: "D1 read failed",
              name: "DriverFailed",
              operations: ["cleanUpAvatar"],
            },
          ],
        });
      })
  );
});

type StepDo = (
  name: string,
  config: WorkflowStepConfig,
  callback: () => Promise<readonly string[]>
) => Promise<readonly string[]>;

type StepSleep = (name: string, duration: number) => Promise<void>;

/** Cloudflare's steps, each running its callback once. */
const makeCloudflareSteps = () => {
  const stepDo = vi.fn<StepDo>((_name, _config, callback) => callback());
  const sleep = vi.fn<StepSleep>().mockResolvedValue();

  return { sleep, stepDo, steps: { do: stepDo, sleep } };
};

/** What a step answers with when Cloudflare gives it up. */
type StepFailure = Effect.Error<ReturnType<CleanupSteps["Service"]["do"]>>;

const withCloudflare = <A>(
  cloudflare: ReturnType<typeof makeCloudflareSteps>,
  use: (steps: CleanupSteps["Service"]) => Effect.Effect<A, StepFailure>
) =>
  Effect.gen(function* () {
    const steps = yield* CleanupSteps;

    return yield* use(steps);
  }).pipe(
    Effect.provide(CleanupSteps.layerFor(cloudflare.steps)),
    Effect.map((value) => ({ value })),
    Effect.catchTag("AvatarCleanupStepFailed", () =>
      Effect.succeed("step failed")
    )
  );

describe("CleanupSteps.layerFor", () => {
  it.effect(
    "should run the attempt as a named step Cloudflare retries with backoff when a step runs",
    () =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();

        const outcome = yield* withCloudflare(cloudflare, (steps) =>
          steps.do("read the row", Effect.succeed([OLD_KEY]))
        );

        expect({
          calls: cloudflare.stepDo.mock.calls.map(([name, config]) => [
            name,
            config,
          ]),
          outcome,
        }).toStrictEqual({
          calls: [
            [
              "read the row",
              {
                retries: {
                  backoff: "exponential",
                  delay: "10 seconds",
                  limit: 5,
                },
              },
            ],
          ],
          outcome: { value: [OLD_KEY] },
        });
      })
  );

  it.effect(
    "should report what the attempt reports through the step's own services when the attempt runs",
    () =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();

        yield* withCloudflare(cloudflare, (steps) =>
          steps.do(
            "remove",
            reportError(
              "attempt.event",
              DriverFailed.make({ message: "attempt failed" })
            ).pipe(Effect.as([]))
          )
        );
        const reported = yield* capturedReports;

        expect(reported).toStrictEqual([
          {
            event: "attempt.event",
            message: "attempt failed",
            name: "DriverFailed",
            operations: [],
          },
        ]);
      })
  );

  it.effect(
    "should fail with the step's error when the attempt fails and Cloudflare gives up",
    () =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();

        const outcome = yield* withCloudflare(cloudflare, (steps) =>
          steps.do("remove", persistenceFailure("R2 delete failed"))
        );

        expect(outcome).toBe("step failed");
      })
  );

  it.effect(
    "should sleep for the duration in milliseconds when the cleanup waits",
    () =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();

        const outcome = yield* withCloudflare(cloudflare, (steps) =>
          steps.sleep("wait", Duration.minutes(1)).pipe(Effect.as("slept"))
        );

        expect({
          calls: cloudflare.sleep.mock.calls,
          outcome,
        }).toStrictEqual({
          calls: [["wait", 60_000]],
          outcome: { value: "slept" },
        });
      })
  );

  it.effect("should fail with the step's error when the sleep fails", () =>
    Effect.gen(function* () {
      const cloudflare = makeCloudflareSteps();
      cloudflare.sleep.mockRejectedValue(
        DriverFailed.make({ message: "sleep failed" })
      );

      const outcome = yield* withCloudflare(cloudflare, (steps) =>
        steps.sleep("wait", Duration.minutes(1))
      );

      expect(outcome).toBe("step failed");
    })
  );
});

/** What a job answers, with a step Cloudflare gave up on as "step failed". */
const outcomeOf = (
  run: ReturnType<typeof makeFakes>["run"],
  job: AvatarCleanupJob
) =>
  run(job).pipe(
    Effect.catchTag("AvatarCleanupStepFailed", () =>
      Effect.succeed("step failed")
    )
  );

describe("cleanUpAvatar once Cloudflare gives up on a step", () => {
  it.effect.each([
    ["names the previous key", Option.some(OLD_KEY), OLD_KEY],
    ["names no previous key", Option.none(), "no key"],
  ] satisfies [string, Option.Option<string>, string][])(
    "should report the objects a settlement leaves when its wait fails for good and it %s",
    ([_label, previousKey, previousNamed]) =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();
        cloudflare.sleep.mockRejectedValue(
          DriverFailed.make({ message: "sleep failed" })
        );
        const { run } = makeFakes(CleanupSteps.layerFor(cloudflare.steps));

        const outcome = yield* outcomeOf(
          run,
          AvatarSettlementJob.make({
            key: NEW_KEY,
            previousKey,
            userId: "user-1",
          })
        );

        const reported = yield* capturedReports;

        expect({ outcome, reported }).toStrictEqual({
          outcome: "step failed",
          reported: [
            {
              event: "avatarCleanup.abandoned",
              message: `${NEW_KEY} or ${previousNamed} stays in the bucket, because its cleanup failed on every attempt`,
              name: "AvatarCleanupAbandoned",
              operations: ["cleanUpAvatar"],
            },
          ],
        });
      })
  );

  it.effect(
    "should still remove the other objects and report the one left when a removal fails for good",
    () =>
      Effect.gen(function* () {
        const cloudflare = makeCloudflareSteps();

        const { find, remove, run } = makeFakes(
          CleanupSteps.layerFor(cloudflare.steps)
        );

        find.mockReturnValue(Effect.succeedNone);
        remove
          .mockReturnValueOnce(persistenceFailure("R2 delete failed"))
          .mockReturnValue(Effect.void);

        const outcome = yield* outcomeOf(run, settlement);
        const reported = yield* capturedReports;

        expect({
          abandoned: reported
            .filter(({ name }) => name === "AvatarCleanupAbandoned")
            .map(({ message }) => message),
          outcome,
          removeCalls: remove.mock.calls,
        }).toStrictEqual({
          abandoned: [
            `${NEW_KEY} stays in the bucket, because its cleanup failed on every attempt`,
          ],
          outcome: "step failed",
          removeCalls: [[NEW_KEY], [OLD_KEY]],
        });
      })
  );
});
