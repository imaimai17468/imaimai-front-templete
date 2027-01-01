import { describe, expect, it, vi } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Array, pipe } from "effect";
import { avatarUrlForKey } from "@/data/user/avatar-url";
import { AvatarBucket, AvatarKeyIds } from "@/data/user/avatar/bucket";
import { UserPersistenceError } from "@/data/user/persistence";
import { DriverFailed } from "@/shared/testing/defect";
import { capturedReports } from "@/shared/testing/error-reports";
import {
  AvatarCleanup,
  AvatarCleanupNotStarted,
  AvatarRemovalJob,
  AvatarSettlementJob,
} from "./avatar-cleanup.server.ts";
import {
  AvatarTypeUnsupported,
  AvatarUploadFailed,
  AvatarWriter,
  UserAvatarKeys,
} from "./avatar-update.server.ts";

const AVATAR_UUID = "123e4567-e89b-42d3-a456-426614174000";
const OTHER_UUID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const NEW_KEY = `user-1/avatars/${AVATAR_UUID}.png`;
const NEW_URL = avatarUrlForKey(NEW_KEY);
const OLD_KEY = "user-1/avatar.jpg";
const TEST_CLOCK_INSTANT = "1970-01-01T00:00:00.000Z";

const persistenceFailure = (message: string) =>
  Effect.fail(
    UserPersistenceError.make({ cause: DriverFailed.make({ message }) })
  );

const removal = (key: string) =>
  AvatarRemovalJob.make({ key, userId: "user-1" });

const settlement = (previousKey: Option.Option<string>) =>
  AvatarSettlementJob.make({
    key: NEW_KEY,
    previousKey,
    userId: "user-1",
  });

const notStarted = Effect.fail(
  AvatarCleanupNotStarted.make({
    cause: DriverFailed.make({ message: "Workflow create failed" }),
  })
);

const makeFakes = () => {
  const findAvatarKey = vi.fn<UserAvatarKeys["Service"]["find"]>();
  const setAvatarKey = vi.fn<UserAvatarKeys["Service"]["set"]>();
  const remove = vi.fn<AvatarBucket["Service"]["remove"]>();
  const upload = vi.fn<AvatarBucket["Service"]["put"]>();
  const schedule = vi.fn<AvatarCleanup["Service"]["schedule"]>();

  findAvatarKey.mockReturnValue(Effect.succeedSome(Option.some(OLD_KEY)));
  setAvatarKey.mockReturnValue(Effect.succeed(1));
  remove.mockReturnValue(Effect.void);
  upload.mockReturnValue(Effect.void);
  schedule.mockReturnValue(Effect.void);

  const layer = AvatarWriter.layerNoDeps.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(
          AvatarKeyIds,
          AvatarKeyIds.of({ next: Effect.succeed(AVATAR_UUID) })
        ),
        Layer.succeed(
          AvatarBucket,
          AvatarBucket.of({
            get: vi.fn<AvatarBucket["Service"]["get"]>(),
            put: upload,
            remove,
          })
        ),
        Layer.succeed(
          UserAvatarKeys,
          UserAvatarKeys.of({ find: findAvatarKey, set: setAvatarKey })
        ),
        Layer.succeed(AvatarCleanup, AvatarCleanup.of({ schedule }))
      )
    )
  );

  const runOrFailure = <A, E>(
    call: (writer: AvatarWriter["Service"]) => Effect.Effect<A, E>
  ): Effect.Effect<A | E> =>
    Effect.gen(function* () {
      const writer = yield* AvatarWriter;

      return yield* call(writer);
    }).pipe(
      Effect.provide(layer),
      Effect.catch((error) => Effect.succeed(error))
    );

  return {
    findAvatarKey,
    remove,
    runOrFailure,
    schedule,
    setAvatarKey,
    upload,
  };
};

const imageFile = (mimeType: string, bytes: number[]) =>
  new File([new Uint8Array(bytes)], "avatar", { type: mimeType });

const validPng = () =>
  imageFile("image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("AvatarWriter.replace", () => {
  it.effect.each([
    ["the MIME type is unsupported", imageFile("image/svg+xml", [0x3c])],
    [
      "the bytes do not match the MIME type",
      imageFile("image/png", [0xff, 0xd8, 0xff]),
    ],
  ] satisfies [string, File][])(
    "should avoid every mutation when %s",
    ([_label, file]) =>
      Effect.gen(function* () {
        const { runOrFailure, schedule, setAvatarKey, upload } = makeFakes();

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", file)
        );

        expect({
          result,
          scheduleCalls: schedule.mock.calls,
          updateCalls: setAvatarKey.mock.calls,
          uploadCalls: upload.mock.calls,
        }).toStrictEqual({
          result: AvatarTypeUnsupported.make(),
          scheduleCalls: [],
          updateCalls: [],
          uploadCalls: [],
        });
      })
  );

  it.effect(
    "should persist a unique key and schedule the prior object's removal when every step succeeds",
    () =>
      Effect.gen(function* () {
        const { remove, runOrFailure, schedule, setAvatarKey, upload } =
          makeFakes();

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        expect({
          removeCalls: remove.mock.calls,
          result,
          scheduleCalls: schedule.mock.calls,
          updateCalls: pipe(
            setAvatarKey.mock.calls,
            Array.map(([userId, previousKey, avatarKey, updatedAt]) => [
              userId,
              previousKey,
              avatarKey,
              DateTime.formatIso(updatedAt),
            ])
          ),
          uploadKey: upload.mock.calls[0]?.[0],
        }).toStrictEqual({
          removeCalls: [],
          result: { avatarUrl: NEW_URL, cleanup: "scheduled" },
          scheduleCalls: [[removal(OLD_KEY)]],
          updateCalls: [
            ["user-1", Option.some(OLD_KEY), NEW_KEY, TEST_CLOCK_INSTANT],
          ],
          uploadKey: NEW_KEY,
        });
      })
  );

  it.effect(
    "should leave the object in place when the stored key names another owner",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, upload } = makeFakes();
        findAvatarKey.mockReturnValue(
          Effect.succeedSome(Option.some("user-2/avatar.png"))
        );

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({
          reported,
          result,
          scheduleCalls: schedule.mock.calls,
          uploadKey: upload.mock.calls[0]?.[0],
        }).toStrictEqual({
          reported: [
            {
              event: "user.removePrevious",
              message: "user-2/avatar.png does not belong to user-1",
              name: "AvatarKeyNotOwned",
              operations: ["AvatarWriter.replace"],
            },
          ],
          result: { avatarUrl: NEW_URL, cleanup: "nothing-owed" },
          scheduleCalls: [],
          uploadKey: NEW_KEY,
        });
      })
  );

  it.effect("should report a failure when the current row is absent", () =>
    Effect.gen(function* () {
      const { findAvatarKey, runOrFailure, upload } = makeFakes();
      findAvatarKey.mockReturnValue(Effect.succeedNone);

      const result = yield* runOrFailure((writer) =>
        writer.replace("user-1", validPng())
      );

      expect({ result, uploadCalls: upload.mock.calls }).toStrictEqual({
        result: AvatarUploadFailed.make(),
        uploadCalls: [],
      });
    })
  );

  it.effect("should report a failure when reading the current row fails", () =>
    Effect.gen(function* () {
      const { findAvatarKey, runOrFailure, upload } = makeFakes();
      findAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));

      const result = yield* runOrFailure((writer) =>
        writer.replace("user-1", validPng())
      );

      const reported = yield* capturedReports;

      expect({
        reported,
        result,
        uploadCalls: upload.mock.calls,
      }).toStrictEqual({
        reported: [
          {
            event: "user.findAvatarKey",
            message: "D1 failed",
            name: "DriverFailed",
            operations: ["AvatarWriter.replace"],
          },
        ],
        result: AvatarUploadFailed.make(),
        uploadCalls: [],
      });
    })
  );

  it.effect("should report a failure when the upload fails", () =>
    Effect.gen(function* () {
      const { runOrFailure, schedule, upload } = makeFakes();
      upload.mockReturnValue(persistenceFailure("R2 put failed"));

      const result = yield* runOrFailure((writer) =>
        writer.replace("user-1", validPng())
      );

      const reported = yield* capturedReports;

      expect({
        reported,
        result,
        scheduleCalls: schedule.mock.calls,
      }).toStrictEqual({
        reported: [
          {
            event: "user.upload",
            message: "R2 put failed",
            name: "DriverFailed",
            operations: ["AvatarWriter.replace"],
          },
        ],
        result: AvatarUploadFailed.make(),
        scheduleCalls: [],
      });
    })
  );

  it.effect(
    "should schedule the new object's removal and preserve the old one when the update fails",
    () =>
      Effect.gen(function* () {
        const { runOrFailure, schedule, setAvatarKey } = makeFakes();
        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({
          reported,
          result,
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          reported: [
            {
              event: "user.setAvatarKey",
              message: "D1 failed",
              name: "DriverFailed",
              operations: ["AvatarWriter.replace", "wroteOneRow"],
            },
          ],
          result: AvatarUploadFailed.make(),
          scheduleCalls: [[removal(NEW_KEY)]],
        });
      })
  );

  it.effect(
    "should schedule the new object's removal when the update touches zero rows",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        setAvatarKey.mockReturnValue(Effect.succeed(0));

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({
          findCalls: findAvatarKey.mock.calls.length,
          reported,
          result,
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          findCalls: 1,
          reported: [
            {
              event: "user.setAvatarKey",
              message: "expected 1 row, got 0",
              name: "UnexpectedRowCount",
              operations: ["AvatarWriter.replace", "wroteOneRow"],
            },
          ],
          result: AvatarUploadFailed.make(),
          scheduleCalls: [[removal(NEW_KEY)]],
        });
      })
  );

  it.effect(
    "should keep the new avatar when the update fails after the row already took the new key",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));
        findAvatarKey
          .mockReturnValueOnce(Effect.succeedSome(Option.some(OLD_KEY)))
          .mockReturnValueOnce(Effect.succeedSome(Option.some(NEW_KEY)));

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        expect({ result, scheduleCalls: schedule.mock.calls }).toStrictEqual({
          result: { avatarUrl: NEW_URL, cleanup: "scheduled" },
          scheduleCalls: [[removal(OLD_KEY)]],
        });
      })
  );

  it.effect(
    "should schedule a settlement when the update fails and the row cannot be read again",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));
        findAvatarKey
          .mockReturnValueOnce(Effect.succeedSome(Option.some(OLD_KEY)))
          .mockReturnValueOnce(persistenceFailure("D1 read failed"));

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({
          reported,
          result,
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          reported: [
            {
              event: "user.setAvatarKey",
              message: "D1 failed",
              name: "DriverFailed",
              operations: ["AvatarWriter.replace", "wroteOneRow"],
            },
            {
              event: "user.rereadAvatarKey",
              message: "D1 read failed",
              name: "DriverFailed",
              operations: ["AvatarWriter.replace"],
            },
          ],
          result: AvatarUploadFailed.make(),
          scheduleCalls: [[settlement(Option.some(OLD_KEY))]],
        });
      })
  );

  it.effect(
    "should name no previous key in the report when the row held none and its settlement cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));
        findAvatarKey
          .mockReturnValueOnce(Effect.succeedSome(Option.none()))
          .mockReturnValueOnce(persistenceFailure("D1 read failed"));
        schedule.mockReturnValue(notStarted);

        yield* runOrFailure((writer) => writer.replace("user-1", validPng()));
        const reported = yield* capturedReports;

        expect({
          reported: pipe(
            reported,
            Array.filter(({ name }) => name === "AvatarCleanupUnscheduled"),
            Array.map(({ message }) => message)
          ),
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          reported: [
            `${NEW_KEY} or no key stays in the bucket, because its cleanup could not be scheduled`,
          ],
          scheduleCalls: [[settlement(Option.none())]],
        });
      })
  );

  it.effect.each([
    [
      "another upload replaced the row before the read-back",
      Effect.succeedSome(Option.some(`user-1/avatars/${OTHER_UUID}.png`)),
    ],
    ["the row is gone", Effect.succeedNone],
  ] satisfies [string, ReturnType<UserAvatarKeys["Service"]["find"]>][])(
    "should schedule the new object's removal and the previous one's when the update fails and %s",
    ([_label, reread]) =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));
        findAvatarKey
          .mockReturnValueOnce(Effect.succeedSome(Option.some(OLD_KEY)))
          .mockReturnValueOnce(reread);

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        expect({ result, scheduleCalls: schedule.mock.calls }).toStrictEqual({
          result: AvatarUploadFailed.make(),
          scheduleCalls: [[removal(NEW_KEY)], [removal(OLD_KEY)]],
        });
      })
  );

  it.effect(
    "should report the object left in the bucket when its removal cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const { runOrFailure, schedule, setAvatarKey } = makeFakes();
        setAvatarKey.mockReturnValue(persistenceFailure("D1 failed"));
        schedule.mockReturnValue(notStarted);

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({ reported, result }).toStrictEqual({
          reported: [
            {
              event: "user.setAvatarKey",
              message: "D1 failed",
              name: "DriverFailed",
              operations: ["AvatarWriter.replace", "wroteOneRow"],
            },
            {
              event: "user.scheduleCleanup",
              message: "Workflow create failed",
              name: "DriverFailed",
              operations: ["AvatarWriter.replace"],
            },
            {
              event: "user.scheduleCleanup",
              message: `${NEW_KEY} stays in the bucket, because its cleanup could not be scheduled`,
              name: "AvatarCleanupUnscheduled",
              operations: ["AvatarWriter.replace"],
            },
          ],
          result: AvatarUploadFailed.make(),
        });
      })
  );

  it.effect(
    "should answer not-scheduled without failing the new avatar when the previous object's removal cannot be scheduled",
    () =>
      Effect.gen(function* () {
        const { runOrFailure, schedule } = makeFakes();
        schedule.mockReturnValue(notStarted);

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        const reported = yield* capturedReports;

        expect({
          reported: pipe(
            reported,
            Array.map(({ message }) => message)
          ),
          result,
        }).toStrictEqual({
          reported: [
            "Workflow create failed",
            `${OLD_KEY} stays in the bucket, because its cleanup could not be scheduled`,
          ],
          result: { avatarUrl: NEW_URL, cleanup: "not-scheduled" },
        });
      })
  );

  it.effect(
    "should require the row to hold no key and owe no cleanup when the row held no prior avatar",
    () =>
      Effect.gen(function* () {
        const { findAvatarKey, runOrFailure, schedule, setAvatarKey } =
          makeFakes();

        findAvatarKey.mockReturnValue(Effect.succeedSome(Option.none()));

        const result = yield* runOrFailure((writer) =>
          writer.replace("user-1", validPng())
        );

        expect({
          previousKeys: pipe(
            setAvatarKey.mock.calls,
            Array.map(([, previousKey]) => previousKey)
          ),
          result,
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          previousKeys: [Option.none()],
          result: { avatarUrl: NEW_URL, cleanup: "nothing-owed" },
          scheduleCalls: [],
        });
      })
  );
});

const PNG_KEY = NEW_KEY;
const GIF_KEY = `user-1/avatars/${AVATAR_UUID}.gif`;

const validGif = () =>
  imageFile("image/gif", [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

/**
 * A row that the fakes read and write, so two uploads that both read
 * `OLD_KEY` before either writes meet the same compare-and-set a D1
 * `where avatarKey = ?` performs.
 */
const makeSharedRow = () => {
  const fakes = makeFakes();
  const store = { row: Option.some(OLD_KEY) };
  fakes.setAvatarKey.mockImplementation((_userId, previousKey, avatarKey) =>
    Effect.sync(() => {
      if (Option.getOrNull(store.row) !== Option.getOrNull(previousKey)) {
        return 0;
      }

      store.row = Option.some(avatarKey);

      return 1;
    })
  );

  return { ...fakes, store };
};

const raceCases = [
  ["the PNG upload writes first", validPng, validGif, PNG_KEY, GIF_KEY],
  ["the GIF upload writes first", validGif, validPng, GIF_KEY, PNG_KEY],
] satisfies [string, () => File, () => File, string, string][];

describe("AvatarWriter.replace racing another upload", () => {
  it.effect.each(raceCases)(
    "should leave the row naming the winner and schedule the removal of the previous object and the loser's when %s",
    ([_label, firstFile, secondFile, winnerKey, loserKey]) =>
      Effect.gen(function* () {
        const { runOrFailure, schedule, store } = makeSharedRow();

        const results = yield* runOrFailure((writer) =>
          Effect.all(
            [
              writer.replace("user-1", firstFile()),
              writer.replace("user-1", secondFile()).pipe(Effect.flip),
            ],
            { concurrency: 1 }
          )
        );

        expect({
          results,
          row: store.row,
          scheduleCalls: schedule.mock.calls,
        }).toStrictEqual({
          results: [
            { avatarUrl: avatarUrlForKey(winnerKey), cleanup: "scheduled" },
            AvatarUploadFailed.make(),
          ],
          row: Option.some(winnerKey),
          scheduleCalls: [[removal(OLD_KEY)], [removal(loserKey)]],
        });
      })
  );
});
