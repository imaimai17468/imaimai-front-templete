/**
 * This oracle owns `AvatarWriter.replace`'s promise that a user's row and the
 * avatar bucket stay consistent through failures, concurrent uploads and the
 * cleanup jobs the writer schedules, and that each call answers what its own
 * store operations decided, checked once every call has answered and every
 * job it scheduled has run. It owns `avatarWriter` in
 * `avatar-update.server.ts`, and `settleKeyWrite`, `unreferencedKeys` and
 * `ownAvatarKeys` in `avatar-cleanup.server.ts`.
 *
 * ```ts
 * replace(user, png) // → afterwards, and after every job, the row names no object or one the bucket holds
 * replace(user, png) // → once every job has run, an object the row does not name stays only where its job was not scheduled and that was reported
 * replace(user, a) ‖ replace(user, b) // → when both read the same key, at most one moves the row; the other answers AvatarUploadFailed
 * replace(user, svg) // → AvatarTypeUnsupported, and no store is touched
 * replace(user, png) // → { avatarUrl, cleanup: "scheduled" } when every step succeeds
 * ```
 *
 * Why does a failed key write read the row back before it schedules a
 * removal? D1 can report a write as failed after applying it, so a writer that
 * removes its new object on every reported failure leaves the row naming a
 * deleted object.
 *
 * Four parts decide the outcome. The row is the user's `avatarKey` column,
 * which `set` moves only while it still holds the key `find` returned. The
 * bucket holds the objects. The read-back is the second `find` a call makes
 * after a failed `set`, which tells a write that applied from one that did
 * not. A job is an `avatar-cleanup` Workflow instance a call schedules: a
 * removal deletes one object, and a settlement, scheduled where the read-back
 * failed too, waits, reads the row in a retried step, and removes what the row
 * does not hold. A job runs while later calls proceed, and Cloudflare retries
 * each of its steps while the step fails.
 *
 * Law A1 (the row's object): for every history, the row's key once every call
 * has answered and every job has run is none or names an object in the
 * bucket. The `AvatarWriter` doc comment says the previous object's removal
 * "is scheduled only once the row is known to hold the new key", "so the row
 * never references a deleted object". A caller who breaks it sees a broken
 * image.
 *
 * Law A2 (unreferenced objects): for every history, once every job has run,
 * an object other than the one the row names stays in the bucket only where
 * the writer reported it: `AvatarCleanupUnscheduled` naming the object under
 * `user.scheduleCleanup`, beside the cause Cloudflare gave, for a job
 * Cloudflare refused to start, and `AvatarKeyNotOwned` for another user's
 * object, which is never removed. The `AvatarWriter` doc comment says "an
 * object the row does not reference stays with no job to remove it only where
 * Cloudflare refused to start that job, which the call reports as
 * `AvatarCleanupUnscheduled` naming the object, or where the previous key
 * names another user's object, which it reports as `AvatarKeyNotOwned` and
 * never removes".
 *
 * Law A3 (one winner): for every history, of the calls that read the same
 * previous key, at most one moves the row, and each other answers
 * `AvatarUploadFailed`. The doc comment says "of two uploads that read the
 * same key one wins, and the other schedules the removal of its own new
 * object and answers `AvatarUploadFailed`".
 *
 * Law A4 (each call's answer): for every history, a call makes the store
 * operations and schedules the jobs its earlier operations decided, and
 * answers what they decided, as the example tests in
 * `avatar-update.server.test.ts` state: a file whose type or bytes are not an
 * accepted image answers `AvatarTypeUnsupported` and touches no store; a call
 * that reads no row, or whose upload fails, answers `AvatarUploadFailed` and
 * writes no key; a missed write schedules the new object's removal; a landed
 * write schedules the removal of the user's own previous object and answers
 * the new object's URL, with `cleanup` naming whether nothing was owed, the
 * job was scheduled, or scheduling it failed; a write overtaken before its
 * read-back schedules the removal of both objects; and a write whose
 * read-back failed schedules a settlement. Every call but a landed write
 * answers `AvatarUploadFailed`.
 *
 * Every law also requires each call to answer with a value its type declares,
 * since a law about what a call reported cannot hold for a call that died.
 *
 * The model replays the store operations the trace records against a Map for
 * the row and a Set for the bucket, deciding each operation's outcome from the
 * history's faults alone, and derives from those outcomes the operations, the
 * jobs and the answer each call owes. Histories run one to three calls on one
 * user, with a row that is missing, holds no key, holds the user's own key, or
 * holds another user's key, and give each call a file kind, a fault for every
 * store operation it makes, whether Cloudflare starts its jobs, and how many
 * times each step of its jobs fails before it succeeds. A list of choices
 * orders the store operations across calls and jobs, so two calls can both
 * read a key before either writes, and a job can run before a later call
 * reads the row. The driver runs the real writer over in-memory stand-ins for
 * `UserAvatarKeys`, `AvatarBucket`, `AvatarKeyIds` and `AvatarCleanup`, runs
 * each job it schedules through the real `cleanUpAvatar` with steps that
 * retry a failed attempt, and records each call's answer and every report the
 * writers and the jobs wrote.
 *
 * Limits: an R2 removal that reports failure after removing the object is not
 * modelled, and neither is a job step that fails on every retry Cloudflare
 * allows, which leaves the instance errored. A key is the user's own when it
 * starts with their id and `/avatars/`, which is narrower than
 * `isOwnAvatarKey`, whose own tests judge it. The D1 adapter in
 * `UserAvatarKeys.layer` and the Workflow binding in `AvatarCleanup.layer`
 * are judged by their own tests, not here.
 */
import {
  differs,
  oracleProperty,
  pass,
  scheduleFrom,
  violation,
  withinTurns,
} from "@tanstack/oracles";
import type { DataScheduler, Observation, Verdict } from "@tanstack/oracles";
import {
  Array,
  Cause,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Match,
  Option,
  Schema,
} from "effect";
import { TestConsole } from "effect/testing";
import * as fc from "fast-check";
import { avatarUrlForKey } from "@/data/user/avatar-url";
import { AvatarBucket, AvatarKeyIds } from "@/data/user/avatar/bucket";
import { UserPersistenceError } from "@/data/user/persistence";
import { DriverFailed } from "@/shared/testing/defect";
import { capturedReports } from "@/shared/testing/error-reports";
import { runExitForOracle, runForOracle } from "@/shared/testing/oracle-run";
import {
  CleanupSteps,
  cleanUpAvatar,
} from "./avatar-cleanup-workflow.server.ts";
import {
  AvatarCleanup,
  AvatarCleanupJobSchema,
  AvatarCleanupNotStarted,
} from "./avatar-cleanup.server.ts";
import type { AvatarCleanupJob } from "./avatar-cleanup.server.ts";
import { AvatarWriter, UserAvatarKeys } from "./avatar-update.server.ts";
import type { AvatarUpdated } from "./avatar-update.server.ts";

const USER = "user-1";
const OWN_PREFIX = `${USER}/avatars/`;
const OWN_KEY = `${OWN_PREFIX}00000000-0000-4000-8000-000000000000.png`;
const FOREIGN_KEY = "user-2/avatars/00000000-0000-4000-8000-000000000000.png";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** How many attempts a job step makes before the stand-in steps give up. */
const STEP_ATTEMPTS = 6;

type FileKind = "png" | "mismatched" | "unsupported";

type Outcome = "ok" | "fails";

type SetOutcome = "ok" | "fails" | "applied-fails";

type InitialRow = "missing" | "no-key" | "own" | "foreign";

interface Call {
  readonly file: FileKind;
  readonly find: Outcome;
  readonly put: Outcome;
  readonly set: SetOutcome;
  readonly reread: Outcome;
  /** Whether Cloudflare starts the jobs this call schedules. */
  readonly schedule: Outcome;
  /** How many times each step of this call's jobs fails before it succeeds. */
  readonly stepFaults: number;
}

interface History {
  readonly row: InitialRow;
  readonly calls: readonly Call[];
  readonly schedule: readonly number[];
}

const KeyViewSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("no-key") }),
  Schema.Struct({ key: Schema.String, kind: Schema.Literal("key") }),
]);

type KeyView = typeof KeyViewSchema.Type;

const RowViewSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("missing") }),
  KeyViewSchema,
]);

type RowView = typeof RowViewSchema.Type;

/**
 * One store operation a call or one of its jobs made. `job` is -1 for the
 * call's own operations and the job's position among the call's jobs
 * otherwise; `attempt` counts a job step's attempts from 0. `key` is empty
 * for a `find` and a `sleep`, and names the job for a `schedule`.
 */
const StoreEventSchema = Schema.Struct({
  attempt: Schema.Number,
  call: Schema.Number,
  job: Schema.Number,
  key: Schema.String,
  op: Schema.Literals(["find", "put", "remove", "schedule", "set", "sleep"]),
  previous: KeyViewSchema,
});

type StoreEvent = typeof StoreEventSchema.Type;

const CleanupSchema = Schema.Literals([
  "nothing-owed",
  "scheduled",
  "not-scheduled",
]);

const AnswerSchema = Schema.Union([
  Schema.Struct({
    avatarUrl: Schema.String,
    cleanup: CleanupSchema,
    tag: Schema.Literal("Success"),
  }),
  Schema.Struct({
    tag: Schema.Literals(["AvatarUploadFailed", "AvatarTypeUnsupported"]),
  }),
  Schema.Struct({
    detail: Schema.String,
    tag: Schema.Literals(["Undeclared", "Died"]),
  }),
]);

type Answer = typeof AnswerSchema.Type;

const isSuccess = (
  answer: Answer
): answer is Extract<Answer, { readonly tag: "Success" }> =>
  answer.tag === "Success";

const AnsweredSchema = Schema.Struct({
  answer: AnswerSchema,
  call: Schema.Number,
});

type Answered = typeof AnsweredSchema.Type;

const ReportSchema = Schema.Struct({
  event: Schema.String,
  message: Schema.String,
  name: Schema.String,
});

type Report = typeof ReportSchema.Type;

const FinalSchema = Schema.Struct({
  bucket: Schema.Array(Schema.String),
  row: RowViewSchema,
});

type Final = typeof FinalSchema.Type;

const decodeStoreEvent = Schema.decodeUnknownOption(StoreEventSchema);
const decodeAnswers = Schema.decodeUnknownOption(Schema.Array(AnsweredSchema));
const decodeReports = Schema.decodeUnknownOption(Schema.Array(ReportSchema));
const decodeFinal = Schema.decodeUnknownOption(FinalSchema);

/** The value `replace` declares it succeeds with. */
const decodeUpdated = Schema.decodeUnknownOption(
  Schema.Struct({ avatarUrl: Schema.String, cleanup: CleanupSchema })
);

/** What a call read as the previous key, or that it read none. */
type Read = { readonly kind: "none-read" } | KeyView;

/** What one call's store operations returned, as the model replays them. */
interface CallFacts {
  readonly read: Read;
  readonly put: "none" | "failed" | "stored";
  readonly putKey: string;
  readonly set: "none" | "one-row" | "other-count" | "failed";
  readonly reread: "none" | "held" | "previous" | "overtaken" | "failed";
  /** Each operation the call made, in order, as `describe` writes it. */
  readonly steps: readonly string[];
}

interface Expected {
  readonly final: Final;
  readonly facts: readonly CallFacts[];
  readonly moved: readonly boolean[];
  readonly answers: readonly Answer[];
  readonly owed: readonly (readonly string[])[];
}

/** `whenTrue` where `condition` holds, else `whenFalse`. */
const choose = <A>(condition: boolean, whenTrue: A, whenFalse: A): A =>
  Option.getOrElse(
    Option.liftPredicate(whenTrue, () => condition),
    () => whenFalse
  );

/**
 * A value that is usually `usual`, so most calls get far enough to meet each
 * other, and sometimes one of `rare`.
 */
const mostly = <T extends string | number>(usual: T, ...rare: readonly T[]) =>
  fc.oneof(
    { arbitrary: fc.constant(usual), weight: 3 },
    ...rare.map((value) => ({ arbitrary: fc.constant(value), weight: 1 }))
  );

const callArbitrary: fc.Arbitrary<Call> = fc.record({
  file: mostly<FileKind>("png", "mismatched", "unsupported"),
  find: mostly<Outcome>("ok", "fails"),
  put: mostly<Outcome>("ok", "fails"),
  reread: mostly<Outcome>("ok", "fails"),
  schedule: mostly<Outcome>("ok", "fails"),
  set: mostly<SetOutcome>("ok", "fails", "applied-fails"),
  stepFaults: mostly(0, 1, 2),
});

const historyArbitrary: fc.Arbitrary<History> = fc.record({
  calls: fc.array(callArbitrary, { maxLength: 3, minLength: 1 }),
  row: fc.constantFrom<InitialRow>("missing", "no-key", "own", "foreign"),
  schedule: fc.array(fc.nat({ max: 8 }), { maxLength: 40 }),
});

const healthy: Call = {
  file: "png",
  find: "ok",
  put: "ok",
  reread: "ok",
  schedule: "ok",
  set: "ok",
  stepFaults: 0,
};

const initialRow = (row: InitialRow): RowView =>
  Match.value(row).pipe(
    Match.when("missing", (): RowView => ({ kind: "missing" })),
    Match.when("no-key", (): RowView => ({ kind: "no-key" })),
    Match.when("own", (): RowView => ({ key: OWN_KEY, kind: "key" })),
    Match.when("foreign", (): RowView => ({ key: FOREIGN_KEY, kind: "key" })),
    Match.exhaustive
  );

const keyOf = (view: RowView | Read): Option.Option<string> =>
  Match.value(view).pipe(
    Match.when({ kind: "key" }, ({ key }) => Option.some(key)),
    Match.orElse(() => Option.none<string>())
  );

const initialBucket = (row: RowView): readonly string[] =>
  Option.toArray(keyOf(row));

const sameKey = (left: RowView | Read, right: RowView | Read): boolean =>
  left.kind === right.kind &&
  Option.getOrElse(keyOf(left), () => "") ===
    Option.getOrElse(keyOf(right), () => "");

const storeEventsIn = (trace: readonly Observation[]): readonly StoreEvent[] =>
  trace
    .filter(({ checkpoint }) => checkpoint === "store")
    .flatMap(({ value }) => Option.toArray(decodeStoreEvent(value)));

const answersIn = (trace: readonly Observation[]): readonly Answered[] =>
  trace
    .filter(({ checkpoint }) => checkpoint === "answers")
    .flatMap(({ value }) => Option.getOrElse(decodeAnswers(value), () => []));

const reportsIn = (trace: readonly Observation[]): readonly Report[] =>
  trace
    .filter(({ checkpoint }) => checkpoint === "reports")
    .flatMap(({ value }) => Option.getOrElse(decodeReports(value), () => []));

const finalIn = (trace: readonly Observation[]): readonly Final[] =>
  trace
    .filter(({ checkpoint }) => checkpoint === "final")
    .flatMap(({ value }) => Option.toArray(decodeFinal(value)));

const noFacts: CallFacts = {
  put: "none",
  putKey: "",
  read: { kind: "none-read" },
  reread: "none",
  set: "none",
  steps: [],
};

const factsOf = (facts: readonly CallFacts[], index: number): CallFacts =>
  Option.getOrElse(Array.get(facts, index), () => noFacts);

const movedAt = (expected: Expected, index: number): boolean =>
  Option.getOrElse(Array.get(expected.moved, index), () => false);

/** The key id the stand-in `AvatarKeyIds` hands call `index`. */
const keyIdFor = (index: number) =>
  `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

const newKeyFor = (index: number) => `${OWN_PREFIX}${keyIdFor(index)}.png`;

const describeKey = (view: KeyView) =>
  Option.getOrElse(keyOf(view), () => "no key");

const describeJob = (job: AvatarCleanupJob): string =>
  AvatarCleanupJobSchema.match(job, {
    remove: ({ key }) => `remove ${key}`,
    settle: ({ key, previousKey }) =>
      `settle ${key} over ${Option.getOrElse(previousKey, () => "no key")}`,
  });

const describe = (event: StoreEvent): string =>
  Match.value(event.op).pipe(
    Match.when("find", () => "find"),
    Match.when("put", () => `put ${event.key}`),
    Match.when("remove", () => `remove ${event.key}`),
    Match.when("schedule", () => `schedule ${event.key}`),
    Match.when(
      "set",
      () => `set ${event.key} over ${describeKey(event.previous)}`
    ),
    Match.when("sleep", () => "sleep"),
    Match.exhaustive
  );

/** The previous key, where `read` names an object of the user's own. */
const ownPrevious = (read: Read): Option.Option<string> =>
  Option.filter(keyOf(read), (key) => key.startsWith(OWN_PREFIX));

/** Whether the call's key write is known to have landed. */
const landed = (facts: CallFacts): boolean =>
  facts.set === "one-row" ||
  (facts.set === "failed" && facts.reread === "held");

/**
 * Whether the call's failed write was read back holding a third key, so the
 * row references neither its new object nor the one it read.
 */
const overtaken = (facts: CallFacts): boolean =>
  facts.set === "failed" && facts.reread === "overtaken";

/** Whether the call's write and its read-back both failed. */
const unsettled = (facts: CallFacts): boolean =>
  facts.set === "failed" && facts.reread === "failed";

/**
 * The objects the call owes a removal job, in the order it schedules them:
 * the user's own previous object after a landed write, the new object after a
 * missed write, and both after an overtaken one.
 */
const owedRemovals = (facts: CallFacts): readonly string[] => {
  const previous = Option.toArray(ownPrevious(facts.read));

  if (landed(facts)) {
    return previous;
  }

  if (overtaken(facts)) {
    return [facts.putKey, ...previous];
  }

  return [facts.putKey];
};

/**
 * The operations a call owes, in order, from what each earlier one returned:
 * read the row, upload, write the key over the key read, read the row back
 * after a failed write, then schedule a settlement where the read-back failed
 * too, and a removal of each object the row no longer references otherwise.
 */
const owedOperations = (call: Call, facts: CallFacts): readonly string[] => {
  if (call.file !== "png") {
    return [];
  }

  if (facts.read.kind === "none-read") {
    return ["find"];
  }

  const newKey = facts.putKey;

  if (facts.put !== "stored") {
    return ["find", `put ${newKey}`];
  }

  const wrote = [
    "find",
    `put ${newKey}`,
    `set ${newKey} over ${describeKey(facts.read)}`,
  ];

  const settledBy = choose(facts.set === "failed", [...wrote, "find"], wrote);

  if (unsettled(facts)) {
    return [
      ...settledBy,
      `schedule settle ${newKey} over ${describeKey(facts.read)}`,
    ];
  }

  return [
    ...settledBy,
    ...owedRemovals(facts).map((key) => `schedule remove ${key}`),
  ];
};

/** The answer a call owes, from what its own operations returned. */
const owedAnswer = (call: Call, index: number, facts: CallFacts): Answer => {
  if (call.file !== "png") {
    return { tag: "AvatarTypeUnsupported" };
  }

  if (
    facts.read.kind === "none-read" ||
    facts.put !== "stored" ||
    !landed(facts)
  ) {
    return { tag: "AvatarUploadFailed" };
  }

  const owed = Option.isSome(ownPrevious(facts.read));

  return {
    avatarUrl: avatarUrlForKey(newKeyFor(index)),
    cleanup: choose<"nothing-owed" | "scheduled" | "not-scheduled">(
      owed,
      choose<"scheduled" | "not-scheduled">(
        call.schedule === "ok",
        "scheduled",
        "not-scheduled"
      ),
      "nothing-owed"
    ),
    tag: "Success",
  };
};

/** The row, the bucket and the calls' facts the replay carries. */
interface Replay {
  readonly row: Map<string, RowView>;
  readonly bucket: Set<string>;
  readonly facts: CallFacts[];
  readonly moved: boolean[];
}

const replayFind = (
  call: Call,
  before: CallFacts,
  current: RowView,
  isReread: boolean
): CallFacts => {
  if (isReread) {
    const held = Option.exists(keyOf(current), (key) => key === before.putKey);

    return {
      ...before,
      reread: choose<CallFacts["reread"]>(
        call.reread === "fails",
        "failed",
        choose<CallFacts["reread"]>(
          held,
          "held",
          choose<CallFacts["reread"]>(
            sameKey(current, before.read),
            "previous",
            "overtaken"
          )
        )
      ),
    };
  }

  const read = Match.value(current).pipe(
    Match.when({ kind: "missing" }, (): Read => ({ kind: "none-read" })),
    Match.orElse((seen): Read => seen)
  );

  return {
    ...before,
    read: choose<Read>(call.find === "ok", read, { kind: "none-read" }),
  };
};

const replaySet = (
  replay: Replay,
  event: StoreEvent,
  call: Call,
  before: CallFacts,
  current: RowView
): CallFacts => {
  const applies =
    call.set !== "fails" &&
    current.kind !== "missing" &&
    sameKey(current, event.previous);

  if (applies) {
    replay.row.set(USER, { key: event.key, kind: "key" });
    replay.moved[event.call] = true;
  }

  return {
    ...before,
    set: choose<CallFacts["set"]>(
      call.set === "ok",
      choose<CallFacts["set"]>(applies, "one-row", "other-count"),
      "failed"
    ),
  };
};

const replayPut = (
  replay: Replay,
  event: StoreEvent,
  call: Call,
  before: CallFacts
): CallFacts => {
  if (call.put === "ok") {
    replay.bucket.add(event.key);
  }

  return {
    ...before,
    put: choose<CallFacts["put"]>(call.put === "ok", "stored", "failed"),
    putKey: event.key,
  };
};

/** Applies one operation of a call's own to the replay, as D1 and R2 would. */
const replayCallEvent = (
  replay: Replay,
  event: StoreEvent,
  call: Call,
  current: RowView
): void => {
  const previous = factsOf(replay.facts, event.call);
  const before = { ...previous, steps: [...previous.steps, describe(event)] };
  replay.facts[event.call] = Match.value(event.op).pipe(
    Match.when("find", () =>
      replayFind(
        call,
        before,
        current,
        Array.isReadonlyArrayNonEmpty(previous.steps)
      )
    ),
    Match.when("put", () => replayPut(replay, event, call, before)),
    Match.when("set", () => replaySet(replay, event, call, before, current)),
    Match.orElse(() => before)
  );
};

/**
 * Applies one operation of a job to the replay: a removal attempt past the
 * call's step faults deletes the object, and every other job operation leaves
 * the stores as they are.
 */
const replayJobEvent = (replay: Replay, event: StoreEvent, call: Call) => {
  if (event.op === "remove" && event.attempt >= call.stepFaults) {
    replay.bucket.delete(event.key);
  }
};

const replayEvent = (
  replay: Replay,
  history: History,
  event: StoreEvent
): void => {
  const call = Option.getOrElse(
    Array.get(history.calls, event.call),
    () => healthy
  );

  const current = Option.getOrElse(
    Option.fromUndefinedOr(replay.row.get(USER)),
    () => initialRow(history.row)
  );

  if (event.job < 0) {
    replayCallEvent(replay, event, call, current);

    return;
  }

  replayJobEvent(replay, event, call);
};

/**
 * The model. Each store operation's outcome comes from the history's faults,
 * as D1 and R2 decide it: a `set` that does not fail outright applies when the
 * row still holds its previous key, a `find` reads the row as it stands, and a
 * job's removal attempt succeeds once the call's step faults are spent.
 */
const model = (history: History, trace: readonly Observation[]): Expected => {
  const start = initialRow(history.row);

  const replay: Replay = {
    bucket: new Set(initialBucket(start)),
    facts: history.calls.map(() => noFacts),
    moved: history.calls.map(() => false),
    row: new Map([[USER, start]]),
  };

  Array.reduce(storeEventsIn(trace), replay, (replaying, event) => {
    replayEvent(replaying, history, event);

    return replaying;
  });

  return {
    answers: history.calls.map((call, index) =>
      owedAnswer(call, index, factsOf(replay.facts, index))
    ),
    facts: replay.facts,
    final: {
      bucket: [...replay.bucket].toSorted(),
      row: Option.getOrElse(
        Option.fromUndefinedOr(replay.row.get(USER)),
        () => start
      ),
    },
    moved: replay.moved,
    owed: history.calls.map((call, index) =>
      owedOperations(call, factsOf(replay.facts, index))
    ),
  };
};

/** A failure of a store, as the D1 and R2 adapters raise one. */
const storeFailure = (message: string) =>
  Effect.fail(
    UserPersistenceError.make({ cause: DriverFailed.make({ message }) })
  );

const fileOf = (kind: FileKind): File =>
  Match.value(kind).pipe(
    Match.when(
      "png",
      () =>
        new File([new Uint8Array(PNG_SIGNATURE)], "a.png", {
          type: "image/png",
        })
    ),
    Match.when(
      "mismatched",
      () =>
        new File([new TextEncoder().encode("GIF89a......")], "a.png", {
          type: "image/png",
        })
    ),
    Match.when(
      "unsupported",
      () =>
        new File([new Uint8Array(PNG_SIGNATURE)], "a.txt", {
          type: "text/plain",
        })
    ),
    Match.exhaustive
  );

/** The stores the stand-ins share across calls and jobs. */
interface Stores {
  row: RowView;
  readonly bucket: Set<string>;
}

interface DriverOptions {
  /** The read-back answers as though a failed write never applied. */
  readonly rereadIgnoresAppliedWrite: boolean;
}

/** What a call's stand-ins need, and what they keep between operations. */
interface CallScene {
  readonly index: number;
  readonly call: Call;
  readonly stores: Stores;
  readonly scheduler: DataScheduler;
  readonly observe: (checkpoint: string, value: StoreEvent) => void;
  readonly options: DriverOptions;
  readonly reads: RowView[];
  /** The fibers of the jobs every call has started, which the driver joins. */
  readonly jobs: Fiber.Fiber<void>[];
  /** How many jobs this call has started. */
  started: number;
}

/** Waits for the schedule to release the operation, then runs it. */
const released = <A, E>(
  scene: CallScene,
  event: StoreEvent,
  run: () => Effect.Effect<A, E>
) => {
  const actor = choose(
    event.job < 0,
    `c${String(scene.index)}`,
    `j${String(scene.index)}.${String(event.job)}`
  );

  return Effect.promise(() =>
    scene.scheduler.schedule(event.op, `${actor} ${event.op}`)
  ).pipe(
    Effect.andThen(
      Effect.suspend(() => {
        scene.observe("store", event);

        return run();
      })
    )
  );
};

const NO_KEY: KeyView = { kind: "no-key" };

const eventOf = (
  scene: CallScene,
  op: StoreEvent["op"],
  key: string,
  previous: KeyView
): StoreEvent => ({
  attempt: 0,
  call: scene.index,
  job: -1,
  key,
  op,
  previous,
});

const rowKey = (row: RowView) =>
  Option.map(
    Option.liftPredicate(row, (seen) => seen.kind !== "missing"),
    keyOf
  );

const findFor = (scene: CallScene) =>
  released(scene, eventOf(scene, "find", "", NO_KEY), () => {
    const first = !Array.isArrayNonEmpty(scene.reads);

    if (choose(first, scene.call.find, scene.call.reread) === "fails") {
      return storeFailure("find failed");
    }

    const ignored = !first && scene.options.rereadIgnoresAppliedWrite;

    const row = Option.getOrElse(
      Option.filter(Array.head(scene.reads), () => ignored),
      () => scene.stores.row
    );

    scene.reads.push(row);

    return Effect.succeed(rowKey(row));
  });

const setFor = (
  scene: CallScene,
  previousKey: Option.Option<string>,
  avatarKey: string
) => {
  const previous = Option.match(previousKey, {
    onNone: (): KeyView => NO_KEY,
    onSome: (key): KeyView => ({ key, kind: "key" }),
  });

  return released(scene, eventOf(scene, "set", avatarKey, previous), () => {
    if (scene.call.set === "fails") {
      return storeFailure("set failed");
    }

    const holds =
      scene.stores.row.kind !== "missing" &&
      sameKey(scene.stores.row, previous);

    if (holds) {
      scene.stores.row = { key: avatarKey, kind: "key" };
    }

    if (scene.call.set === "applied-fails") {
      return storeFailure("set failed after applying");
    }

    return Effect.succeed(Number(holds));
  });
};

const putFor = (scene: CallScene, key: string) =>
  released(scene, eventOf(scene, "put", key, NO_KEY), () => {
    if (scene.call.put === "fails") {
      return storeFailure("put failed");
    }

    scene.stores.bucket.add(key);

    return Effect.void;
  });

/**
 * One job's stand-ins. Each attempt of a step is its own operation on the
 * job's queue, and fails while the call's step faults are not spent, so the
 * steps retry it.
 */
const jobStandIns = (scene: CallScene, job: number) => {
  const attempts = new Map<string, number>();

  const attemptOf = (step: string) => {
    const attempt = Option.getOrElse(
      Option.fromUndefinedOr(attempts.get(step)),
      () => 0
    );

    attempts.set(step, attempt + 1);

    return attempt;
  };

  const jobEvent = (
    op: StoreEvent["op"],
    key: string,
    attempt: number
  ): StoreEvent => ({
    attempt,
    call: scene.index,
    job,
    key,
    op,
    previous: NO_KEY,
  });

  const faulted = (attempt: number) => attempt < scene.call.stepFaults;

  return Layer.mergeAll(
    Layer.succeed(
      CleanupSteps,
      CleanupSteps.of({
        do: (_name, attempt) =>
          attempt.pipe(
            Effect.retry({ times: STEP_ATTEMPTS - 1 }),
            Effect.orDie
          ),
        sleep: () =>
          released(scene, jobEvent("sleep", "", 0), () => Effect.void),
      })
    ),
    Layer.succeed(
      AvatarBucket,
      AvatarBucket.of({
        get: () => Effect.die("a job never reads an object"),
        put: () => Effect.die("a job never uploads an object"),
        remove: (key) => {
          const attempt = attemptOf(`remove ${key}`);

          return released(scene, jobEvent("remove", key, attempt), () => {
            if (faulted(attempt)) {
              return storeFailure("remove failed");
            }

            scene.stores.bucket.delete(key);

            return Effect.void;
          });
        },
      })
    ),
    Layer.succeed(
      UserAvatarKeys,
      UserAvatarKeys.of({
        find: () => {
          const attempt = attemptOf("find");

          return released(scene, jobEvent("find", "", attempt), () =>
            choose<
              Effect.Effect<
                Option.Option<Option.Option<string>>,
                UserPersistenceError
              >
            >(
              faulted(attempt),
              storeFailure("find failed"),
              Effect.sync(() => rowKey(scene.stores.row))
            )
          );
        },
        set: () => Effect.die("a job never writes the row"),
      })
    )
  );
};

/**
 * Starts `job` as Cloudflare would: on a fiber of its own that runs alongside
 * the calls, through the real `cleanUpAvatar`.
 */
const startJob = (scene: CallScene, job: AvatarCleanupJob) =>
  Effect.suspend(() => {
    const position = scene.started;
    scene.started = position + 1;

    return cleanUpAvatar(job).pipe(
      Effect.asVoid,
      Effect.orDie,
      Effect.provide(jobStandIns(scene, position)),
      Effect.forkDetach
    );
  }).pipe(
    Effect.tap((fiber) =>
      Effect.sync(() => {
        scene.jobs.push(fiber);
      })
    ),
    Effect.asVoid
  );

const scheduleFor = (scene: CallScene, job: AvatarCleanupJob) =>
  released(scene, eventOf(scene, "schedule", describeJob(job), NO_KEY), () =>
    choose<Effect.Effect<void, AvatarCleanupNotStarted>>(
      scene.call.schedule === "fails",
      Effect.fail(
        AvatarCleanupNotStarted.make({
          cause: DriverFailed.make({
            message: `call ${String(scene.index)} schedule failed`,
          }),
        })
      ),
      startJob(scene, job)
    )
  );

/**
 * One call's stand-ins. Each store operation waits for the schedule to
 * release it, on a queue of its own call, so the history decides how the
 * calls interleave.
 */
const standInsFor = (scene: CallScene) =>
  AvatarWriter.layerNoDeps.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(
          AvatarKeyIds,
          AvatarKeyIds.of({ next: Effect.succeed(keyIdFor(scene.index)) })
        ),
        Layer.succeed(
          AvatarBucket,
          AvatarBucket.of({
            get: () => Effect.die("the writer never reads an object"),
            put: (key) => putFor(scene, key),
            remove: () => Effect.die("the writer never removes an object"),
          })
        ),
        Layer.succeed(
          UserAvatarKeys,
          UserAvatarKeys.of({
            find: () => findFor(scene),
            set: (_userId, previousKey, avatarKey) =>
              setFor(scene, previousKey, avatarKey),
          })
        ),
        Layer.succeed(
          AvatarCleanup,
          AvatarCleanup.of({ schedule: (job) => scheduleFor(scene, job) })
        )
      )
    )
  );

const declaredAnswer = (updated: AvatarUpdated): Answer =>
  Option.match(decodeUpdated(updated), {
    onNone: (): Answer => ({
      detail: "a value that is no AvatarUpdated",
      tag: "Undeclared",
    }),
    onSome: ({ avatarUrl, cleanup }): Answer => ({
      avatarUrl,
      cleanup,
      tag: "Success",
    }),
  });

/** One call's answer, with every failure it does not declare as `Died`. */
const answerOf = (scene: CallScene) =>
  Effect.scoped(
    Effect.gen(function* () {
      const context = yield* Layer.build(standInsFor(scene));
      const writer = Context.get(context, AvatarWriter);

      return yield* writer.replace(USER, fileOf(scene.call.file)).pipe(
        Effect.map(declaredAnswer),
        Effect.catchTags({
          AvatarTypeUnsupported: () =>
            Effect.succeed<Answer>({ tag: "AvatarTypeUnsupported" }),
          AvatarUploadFailed: () =>
            Effect.succeed<Answer>({ tag: "AvatarUploadFailed" }),
        })
      );
    })
  ).pipe(
    Effect.catchCause((cause) =>
      Effect.succeed<Answer>({ detail: Cause.pretty(cause), tag: "Died" })
    )
  );

/** The most event-loop turns a history may take before the driver gives up. */
const TURN_LIMIT = 4000;

class HistoryDidNotSettle extends Schema.TaggedError<
  HistoryDidNotSettle,
  { readonly brand: unique symbol }
>()("HistoryDidNotSettle", { turns: Schema.Number }) {}

/** Releases scheduled operations, a turn at a time, until `running` settles. */
const releaseUntilSettled = <A>(
  scheduler: DataScheduler,
  running: Promise<A>,
  turns: number
): Effect.Effect<void, HistoryDidNotSettle> =>
  Effect.promise(() => withinTurns(running, 1)).pipe(
    Effect.flatMap((settledNow) => {
      if (settledNow) {
        return Effect.void;
      }

      if (turns > TURN_LIMIT) {
        return Effect.fail(HistoryDidNotSettle.make({ turns }));
      }

      return Effect.promise(() => scheduler.waitOne()).pipe(
        Effect.andThen(
          Effect.suspend(() =>
            releaseUntilSettled(scheduler, running, turns + 1)
          )
        )
      );
    })
  );

/**
 * Runs the calls side by side, then waits for every job they started, so the
 * reports and the stores are read once the last job has run.
 */
const runCalls = (
  scenes: readonly CallScene[],
  jobs: readonly Fiber.Fiber<void>[]
) =>
  Effect.all(scenes.map(answerOf), {
    concurrency: Math.max(1, scenes.length),
  }).pipe(
    Effect.tap(() => Effect.suspend(() => Fiber.joinAll(jobs))),
    Effect.flatMap((answers) =>
      capturedReports.pipe(Effect.map((reports) => ({ answers, reports })))
    )
  );

/** Everything the driver records, at the checkpoint its name gives. */
type Observed =
  | StoreEvent
  | Final
  | readonly Answered[]
  | readonly Report[]
  | { readonly detail: string };

type Observe = (checkpoint: string, value: Observed) => void;

const record = (
  exit: Exit.Exit<Effect.Success<ReturnType<typeof runCalls>>>,
  stores: Stores,
  observe: Observe
): void => {
  Exit.match(exit, {
    onFailure: (cause) => {
      observe("crash", { detail: Cause.pretty(cause) });
    },
    onSuccess: ({ answers, reports }) => {
      observe(
        "answers",
        answers.map((answer, call) => ({ answer, call }))
      );
      observe(
        "reports",
        reports.map(({ event, message, name }) => ({
          event,
          message,
          name: Option.getOrElse(Option.fromNullOr(name), () => ""),
        }))
      );
    },
  });
  observe("final", {
    bucket: [...stores.bucket].toSorted(),
    row: stores.row,
  });
};

/**
 * The driver hands `oracleProperty` a Promise, so the calls run through
 * `runExitForOracle` here, at the boundary the framework owns.
 */
const makeDriver =
  (options: DriverOptions) =>
  (history: History, observe: Observe): Promise<void> => {
    const scheduler = scheduleFrom(history.schedule);
    const start = initialRow(history.row);

    const stores: Stores = {
      bucket: new Set(initialBucket(start)),
      row: start,
    };

    const jobs: Fiber.Fiber<void>[] = [];

    const scenes = history.calls.map((call, index): CallScene => ({
      call,
      index,
      jobs,
      observe,
      options,
      reads: [],
      scheduler,
      started: 0,
      stores,
    }));

    const running = runExitForOracle(
      runCalls(scenes, jobs).pipe(Effect.provide(TestConsole.layer))
    );

    return runForOracle(
      releaseUntilSettled(scheduler, running, 0).pipe(
        Effect.andThen(Effect.promise(() => running)),
        Effect.andThen((exit) =>
          Effect.sync(() => {
            record(exit, stores, observe);
          })
        )
      )
    );
  };

/**
 * What every law reads first: the calls and their jobs did not crash, the
 * stand-ins ended where the model's replay did, and every call answered with
 * a value its type declares.
 */
const settled = (
  law: string,
  trace: readonly Observation[],
  expected: Expected
): Option.Option<Verdict> => {
  const crash = Array.head(
    trace.filter(({ checkpoint }) => checkpoint === "crash")
  );

  if (Option.isSome(crash)) {
    return Option.some(
      violation("answer", "the calls crashed instead of answering", law, {
        actual: crash.value.value,
        expected: "an answer from every call",
      })
    );
  }

  const final = Option.fromUndefinedOr(
    differs("final", law, finalIn(trace), [expected.final])
  );

  if (Option.isSome(final)) {
    return final;
  }

  return Option.map(
    Array.findFirst(
      answersIn(trace),
      ({ answer }) => answer.tag === "Died" || answer.tag === "Undeclared"
    ),
    (undeclared) =>
      violation(
        "answer",
        `call ${String(undeclared.call)} answered with no value its type declares`,
        law,
        { actual: undeclared.answer, expected: "an answer replace declares" }
      )
  );
};

const checkA1 = (
  _history: History,
  trace: readonly Observation[],
  expected: Expected
): Verdict =>
  Option.getOrElse(settled("A1", trace, expected), () => {
    const { row, bucket } = expected.final;
    const dangling = Option.filter(keyOf(row), (key) => !bucket.includes(key));

    return Option.match(dangling, {
      onNone: () => pass,
      onSome: (key) =>
        violation(
          "final",
          `the row names ${key}, which the bucket does not hold`,
          "A1",
          { actual: bucket, expected: [key] }
        ),
    });
  });

/**
 * Whether the writers reported why `key` stayed: Cloudflare refused the job
 * that would have removed it, reported with the cause it gave, or it is
 * another user's object.
 */
const reportsLeftover = (
  reports: readonly Report[],
  answers: readonly Answered[],
  key: string
): boolean => {
  const named = (event: string, name: string) =>
    reports.some(
      (report) =>
        report.event === event &&
        report.name === name &&
        report.message.includes(key)
    );

  const refusedBy = (call: number) =>
    reports.some(
      (report) =>
        report.event === "user.scheduleCleanup" &&
        report.message === `call ${String(call)} schedule failed`
    );

  const unscheduled =
    named("user.scheduleCleanup", "AvatarCleanupUnscheduled") &&
    answers.some(({ call }) => refusedBy(call));

  const foreign =
    !key.startsWith(OWN_PREFIX) &&
    (named("user.removePrevious", "AvatarKeyNotOwned") ||
      named("avatarCleanup.remove", "AvatarKeyNotOwned"));

  return unscheduled || foreign;
};

const checkA2 = (
  history: History,
  trace: readonly Observation[],
  expected: Expected
): Verdict =>
  Option.getOrElse(settled("A2", trace, expected), () => {
    const { row, bucket } = expected.final;

    const removedForeign = Option.filter(
      keyOf(initialRow(history.row)),
      (key) => !key.startsWith(OWN_PREFIX) && !bucket.includes(key)
    );

    if (Option.isSome(removedForeign)) {
      return violation(
        "final",
        `${removedForeign.value}, another user's object, was removed`,
        "A2",
        { actual: bucket, expected: [removedForeign.value] }
      );
    }

    const reports = reportsIn(trace);
    const answers = answersIn(trace);

    const unexplained = bucket.filter(
      (key) =>
        !Option.exists(keyOf(row), (held) => held === key) &&
        !reportsLeftover(reports, answers, key)
    );

    if (Array.isArrayNonEmpty(unexplained)) {
      return violation(
        "final",
        `${unexplained.join(", ")} stayed in the bucket with no report of an unscheduled or refused removal`,
        "A2",
        { actual: unexplained, expected: [] }
      );
    }

    return pass;
  });

/** The calls that read the same key as `read` and moved the row. */
const moversWith = (expected: Expected, read: Read): readonly number[] =>
  expected.facts.flatMap((other, member) =>
    Array.filter(
      [member],
      () =>
        other.read.kind !== "none-read" &&
        sameKey(other.read, read) &&
        movedAt(expected, member)
    )
  );

const checkA3 = (
  _history: History,
  trace: readonly Observation[],
  expected: Expected
): Verdict =>
  Option.getOrElse(settled("A3", trace, expected), () => {
    const answers = answersIn(trace);

    const readers = expected.facts.flatMap(({ read }, index) =>
      Array.filter([{ index, read }], () => read.kind !== "none-read")
    );

    const crowded = Array.findFirst(readers, ({ read }) =>
      Array.isReadonlyArrayNonEmpty(moversWith(expected, read).slice(1))
    );

    if (Option.isSome(crowded)) {
      const movers = moversWith(expected, crowded.value.read);

      return violation(
        "final",
        `calls ${movers.join(", ")} read the same key and each moved the row`,
        "A3",
        { actual: movers, expected: "at most one call" }
      );
    }

    const loser = Array.findFirst(
      readers,
      ({ index }) =>
        !movedAt(expected, index) &&
        !answers.some(
          ({ answer, call }) =>
            call === index && answer.tag === "AvatarUploadFailed"
        )
    );

    return Option.match(loser, {
      onNone: () => pass,
      onSome: ({ index }) =>
        violation(
          "answer",
          `call ${String(index)} read a key it did not move past, and answered other than AvatarUploadFailed`,
          "A3",
          {
            actual: answers.filter(({ call }) => call === index),
            expected: { tag: "AvatarUploadFailed" },
          }
        ),
    });
  });

/** Where call `index` made other operations, or answered other, than owed. */
const callDeviation = (
  trace: readonly Observation[],
  expected: Expected,
  index: number
): Option.Option<Verdict> =>
  Option.orElse(
    Option.fromUndefinedOr(
      differs(
        "store",
        "A4",
        factsOf(expected.facts, index).steps,
        Option.getOrElse(Array.get(expected.owed, index), () => []),
        `call ${String(index)} made other store operations than its earlier ones decided`
      )
    ),
    () =>
      Option.fromUndefinedOr(
        differs(
          "answer",
          "A4",
          answersIn(trace)
            .filter(({ call }) => call === index)
            .map(({ answer }) => answer),
          Option.toArray(Array.get(expected.answers, index)),
          `call ${String(index)} answered other than its operations decided`
        )
      )
  );

const checkA4 = (
  history: History,
  trace: readonly Observation[],
  expected: Expected
): Verdict =>
  Option.getOrElse(settled("A4", trace, expected), () =>
    Option.getOrElse(
      Array.head(
        history.calls.flatMap((_call, index) =>
          Option.toArray(callDeviation(trace, expected, index))
        )
      ),
      () => pass
    )
  );

const STATES = [
  "write applied but reported failed",
  "same previous key raced",
  "read-back fails",
  "previous key not owned",
  "upload fails",
  "write fails",
  "row missing",
  "first read fails",
  "file rejected",
  "no previous key",
  "write overtaken before its read-back",
  "cleanup not scheduled",
  "cleanup step retried",
  "a job ran before another call answered",
];

/** The states one call's operations entered. */
const callStates = (
  call: Call,
  index: number,
  expected: Expected
): readonly string[] => {
  const facts = factsOf(expected.facts, index);
  const wrote = facts.set !== "none";
  const madeAny = Array.isReadonlyArrayNonEmpty(facts.steps);
  const scheduledAny = facts.steps.some((step) => step.startsWith("schedule"));

  const entered: readonly (readonly [boolean, string])[] = [
    [
      wrote && call.set === "applied-fails",
      "write applied but reported failed",
    ],
    [wrote && call.set === "fails", "write fails"],
    [facts.reread === "failed", "read-back fails"],
    [facts.reread === "overtaken", "write overtaken before its read-back"],
    [facts.put === "failed", "upload fails"],
    [madeAny && call.find === "fails", "first read fails"],
    [!madeAny, "file rejected"],
    [
      (landed(facts) || overtaken(facts)) &&
        Option.exists(keyOf(facts.read), (key) => !key.startsWith(OWN_PREFIX)),
      "previous key not owned",
    ],
    [scheduledAny && call.schedule === "fails", "cleanup not scheduled"],
    [
      scheduledAny && call.schedule === "ok" && call.stepFaults > 0,
      "cleanup step retried",
    ],
  ];

  return entered.flatMap(([holds, state]) =>
    Array.filter([state], () => holds)
  );
};

/** Whether a job's operation came before an operation of another call's own. */
const jobRanEarly = (events: readonly StoreEvent[]): boolean =>
  events.some(
    (job, position) =>
      job.job >= 0 &&
      events
        .slice(position + 1)
        .some((later) => later.job < 0 && later.call !== job.call)
  );

const reached = (
  history: History,
  trace: readonly Observation[],
  expected: Expected
): Iterable<string> => {
  const writers = expected.facts.filter(
    ({ read, set }) => set !== "none" && read.kind !== "none-read"
  );

  const raced = writers.some((writer, index) =>
    writers.some(
      (other, otherIndex) =>
        otherIndex !== index && sameKey(writer.read, other.read)
    )
  );

  return new Set([
    ...history.calls.flatMap((call, index) =>
      callStates(call, index, expected)
    ),
    ...Array.filter(["same previous key raced"], () => raced),
    ...Array.filter(["row missing"], () => history.row === "missing"),
    ...Array.filter(["no previous key"], () => history.row === "no-key"),
    ...Array.filter(["a job ran before another call answered"], () =>
      jobRanEarly(storeEventsIn(trace))
    ),
  ]);
};

const one = (call: Partial<Call>): Call => ({ ...healthy, ...call });

/**
 * Hand-built histories, one or more per state a law depends on. Each is a
 * history the arbitrary generates, so shrinking and replay treat it like any
 * other.
 */
const constructed = [
  {
    build: (): History => ({
      calls: [one({ set: "applied-fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["write applied but reported failed"],
    name: "a write applied but reported failed",
  },
  {
    build: (): History => ({
      calls: [one({}), one({})],
      row: "own",
      schedule: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    }),
    enters: ["same previous key raced"],
    name: "two calls read the same key before either writes",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", set: "applied-fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["write applied but reported failed", "read-back fails"],
    name: "the read-back after an applied write fails",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", set: "fails" })],
      row: "no-key",
      schedule: [],
    }),
    enters: ["write fails", "read-back fails", "no previous key"],
    name: "the read-back after a failed write fails",
  },
  {
    build: (): History => ({
      calls: [one({ schedule: "fails", set: "fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["write fails", "cleanup not scheduled"],
    name: "the new object's removal is not scheduled",
  },
  {
    build: (): History => ({
      calls: [one({ schedule: "fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["cleanup not scheduled"],
    name: "the previous object's removal is not scheduled",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", schedule: "fails", set: "fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["write fails", "read-back fails", "cleanup not scheduled"],
    name: "a settlement is not scheduled",
  },
  {
    build: (): History => ({
      calls: [
        one({ reread: "fails", schedule: "fails", set: "applied-fails" }),
      ],
      row: "own",
      schedule: [],
    }),
    enters: [
      "write applied but reported failed",
      "read-back fails",
      "cleanup not scheduled",
    ],
    name: "an applied write's settlement is not scheduled",
  },
  {
    build: (): History => ({
      calls: [one({ stepFaults: 2 })],
      row: "own",
      schedule: [],
    }),
    enters: ["cleanup step retried"],
    name: "a removal step fails twice before it succeeds",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", set: "applied-fails", stepFaults: 1 })],
      row: "own",
      schedule: [],
    }),
    enters: [
      "write applied but reported failed",
      "read-back fails",
      "cleanup step retried",
    ],
    name: "a settlement's read fails once before it succeeds",
  },
  {
    build: (): History => ({ calls: [one({})], row: "foreign", schedule: [] }),
    enters: ["previous key not owned"],
    name: "the row holds another user's key",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", set: "applied-fails" })],
      row: "foreign",
      schedule: [],
    }),
    enters: ["write applied but reported failed", "read-back fails"],
    name: "a settlement finds the row moved off another user's key",
  },
  {
    build: (): History => ({
      calls: [one({ put: "fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["upload fails"],
    name: "the upload fails",
  },
  {
    build: (): History => ({ calls: [one({})], row: "missing", schedule: [] }),
    enters: ["row missing"],
    name: "the row is missing",
  },
  {
    build: (): History => ({
      calls: [one({ find: "fails" })],
      row: "own",
      schedule: [],
    }),
    enters: ["first read fails"],
    name: "the first read fails",
  },
  {
    build: (): History => ({
      calls: [one({ file: "unsupported" })],
      row: "own",
      schedule: [],
    }),
    enters: ["file rejected"],
    name: "a type the writer does not accept",
  },
  {
    build: (): History => ({
      calls: [one({ file: "mismatched" })],
      row: "own",
      schedule: [],
    }),
    enters: ["file rejected"],
    name: "bytes that do not match the type",
  },
  {
    build: (): History => ({
      calls: [one({}), one({ set: "applied-fails" })],
      row: "own",
      schedule: [3, 1, 3, 0, 3, 3],
    }),
    enters: [
      "write applied but reported failed",
      "write overtaken before its read-back",
    ],
    name: "a write applied but reported failed is overtaken before its read-back",
  },
  {
    build: (): History => ({
      calls: [one({}), one({ set: "applied-fails" })],
      row: "foreign",
      schedule: [3, 1, 3, 0, 3, 3],
    }),
    enters: [
      "write applied but reported failed",
      "write overtaken before its read-back",
      "previous key not owned",
    ],
    name: "an overtaken write whose previous key is not the user's",
  },
  {
    build: (): History => ({
      calls: [one({ reread: "fails", set: "applied-fails" }), one({})],
      row: "own",
      schedule: [0, 1, 1, 1, 1, 1, 1, 1],
    }),
    enters: [
      "write applied but reported failed",
      "read-back fails",
      "a job ran before another call answered",
    ],
    name: "a settlement runs while a later call replaces the row",
  },
  {
    build: (): History => ({ calls: [one({})], row: "no-key", schedule: [] }),
    enters: ["no previous key"],
    name: "a first avatar on a row with no key",
  },
];

const histories = {
  arbitrary: historyArbitrary,
  bases: 1,
  constructed,
  fixedSeeds: [20_261_205],
  runs: 60,
  states: STATES,
};

const honest = makeDriver({ rereadIgnoresAppliedWrite: false });

/** The trace with each answer `change` rewrites replaced. */
const withAnswer = (
  trace: readonly Observation[],
  change: (answer: Answer) => Option.Option<Answer>
): readonly Observation[] =>
  trace.map((observation) =>
    Option.getOrElse(
      Option.map(
        Option.filter(
          decodeAnswers(observation.value),
          () => observation.checkpoint === "answers"
        ),
        (answers): Observation => ({
          checkpoint: "answers",
          value: answers.map(({ answer, call }) => ({
            answer: Option.getOrElse(change(answer), () => answer),
            call,
          })),
        })
      ),
      () => observation
    )
  );

/**
 * The trace as though no job ever removed `key`: its removal events are gone
 * and the final bucket still holds it.
 */
const withKeptObject = (
  trace: readonly Observation[],
  key: string
): readonly Observation[] =>
  trace
    .values()
    .filter(
      (observation) =>
        !Option.exists(
          Option.filter(
            decodeStoreEvent(observation.value),
            () => observation.checkpoint === "store"
          ),
          (event) => event.op === "remove" && event.key === key
        )
    )
    .map((observation) =>
      Option.getOrElse(
        Option.map(
          Option.filter(
            decodeFinal(observation.value),
            () => observation.checkpoint === "final"
          ),
          (final): Observation => ({
            checkpoint: "final",
            value: { ...final, bucket: [...final.bucket, key].toSorted() },
          })
        ),
        () => observation
      )
    )
    .toArray();

/** The trace with every report named `name` dropped. */
const withoutReports = (
  trace: readonly Observation[],
  name: string
): readonly Observation[] =>
  trace.map((observation) =>
    Option.getOrElse(
      Option.map(
        Option.filter(
          decodeReports(observation.value),
          () => observation.checkpoint === "reports"
        ),
        (reports): Observation => ({
          checkpoint: "reports",
          value: reports.filter((report) => report.name !== name),
        })
      ),
      () => observation
    )
  );

const lostRaceAnsweredSuccess: Answer = {
  avatarUrl: "/lost",
  cleanup: "scheduled",
  tag: "Success",
};

oracleProperty({
  calibrations: [
    {
      driver: makeDriver({ rereadIgnoresAppliedWrite: true }),
      history: { constructed: "a write applied but reported failed" },
      law: "A1",
      name: "removes the new object after every failed write without reading back",
    },
  ],
  check: checkA1,
  driver: honest,
  histories,
  id: "avatar-replace.A1-row-names-a-held-object",
  law: {
    authority:
      'AvatarWriter doc comment, avatar-update.server.ts: the previous object\'s removal "is scheduled only once the row is known to hold the new key", "so the row never references a deleted object".',
    limits:
      "An R2 removal that reports failure after removing the object, and a job step that fails on every retry, are not modelled.",
    statement:
      "For every history, the row's avatar key once every call has answered and every job has run is none or names an object in the bucket.",
  },
  model,
  owns: [
    "src/features/profile/avatar-update.server.ts#avatarWriter",
    "src/features/profile/avatar-update.server.ts#cleanupState",
    "src/features/profile/avatar-update.server.ts#scheduleJob",
    "src/features/profile/avatar-update.server.ts#scheduleRemovals",
    "src/features/profile/avatar-update.server.ts#scheduleSettlement",
    "src/features/profile/avatar-cleanup.server.ts#settleKeyWrite",
    "src/features/profile/avatar-cleanup.server.ts#unreferencedKeys",
    "src/features/profile/avatar-cleanup.server.ts#ownAvatarKeys",
  ],
  reached,
});

oracleProperty({
  calibrations: [
    {
      corrupt: (trace) => withoutReports(trace, "AvatarCleanupUnscheduled"),
      history: { constructed: "the new object's removal is not scheduled" },
      law: "A2",
      name: "keeps the unscheduled object without reporting it",
    },
    {
      corrupt: (trace) => withKeptObject(trace, OWN_KEY),
      history: { constructed: "a removal step fails twice before it succeeds" },
      law: "A2",
      name: "leaves the previous object a landed write owed",
    },
  ],
  check: checkA2,
  driver: honest,
  histories,
  id: "avatar-replace.A2-leftovers-are-reported",
  law: {
    authority:
      'AvatarWriter doc comment, avatar-update.server.ts: "an object the row does not reference stays with no job to remove it only where Cloudflare refused to start that job, which the call reports as AvatarCleanupUnscheduled naming the object, or where the previous key names another user\'s object, which it reports as AvatarKeyNotOwned and never removes".',
    limits:
      "Objects the bucket held before the history other than the row's are not modelled, nor is a job step that fails on every retry.",
    statement:
      "For every history, once every job has run, an object other than the one the row names stays in the bucket only where the writer reported it, as AvatarCleanupUnscheduled with the cause Cloudflare gave or as AvatarKeyNotOwned, and no other user's object is removed.",
  },
  model,
  owns: [
    "src/features/profile/avatar-update.server.ts#avatarWriter",
    "src/features/profile/avatar-update.server.ts#cleanupState",
    "src/features/profile/avatar-update.server.ts#scheduleJob",
    "src/features/profile/avatar-update.server.ts#scheduleRemovals",
    "src/features/profile/avatar-update.server.ts#scheduleSettlement",
    "src/features/profile/avatar-cleanup.server.ts#settleKeyWrite",
    "src/features/profile/avatar-cleanup.server.ts#unreferencedKeys",
    "src/features/profile/avatar-cleanup.server.ts#ownAvatarKeys",
  ],
  reached,
});

oracleProperty({
  calibrations: [
    {
      corrupt: (trace) =>
        withAnswer(trace, (answer) =>
          Option.as(
            Option.liftPredicate(
              answer,
              ({ tag }) => tag === "AvatarUploadFailed"
            ),
            lostRaceAnsweredSuccess
          )
        ),
      history: {
        constructed: "two calls read the same key before either writes",
      },
      law: "A3",
      name: "the racer that lost answers success",
    },
  ],
  check: checkA3,
  driver: honest,
  histories,
  id: "avatar-replace.A3-one-winner-per-read-key",
  law: {
    authority:
      'AvatarWriter doc comment, avatar-update.server.ts: "of two uploads that read the same key one wins, and the other schedules the removal of its own new object and answers AvatarUploadFailed".',
    limits:
      "Calls that read no key, because the row was missing, the read failed, or the file was rejected, are outside the law.",
    statement:
      "For every history, of the calls that read the same previous key, at most one moves the row, and each other answers AvatarUploadFailed.",
  },
  model,
  owns: [
    "src/features/profile/avatar-update.server.ts#avatarWriter",
    "src/features/profile/avatar-update.server.ts#cleanupState",
    "src/features/profile/avatar-update.server.ts#scheduleJob",
    "src/features/profile/avatar-update.server.ts#scheduleRemovals",
    "src/features/profile/avatar-update.server.ts#scheduleSettlement",
    "src/features/profile/avatar-cleanup.server.ts#settleKeyWrite",
    "src/features/profile/avatar-cleanup.server.ts#unreferencedKeys",
    "src/features/profile/avatar-cleanup.server.ts#ownAvatarKeys",
  ],
  reached,
});

oracleProperty({
  calibrations: [
    {
      corrupt: (trace) =>
        withAnswer(trace, (answer) =>
          Option.map(
            Option.liftPredicate(answer, isSuccess),
            (success): Answer => ({ ...success, cleanup: "scheduled" })
          )
        ),
      history: {
        constructed: "the previous object's removal is not scheduled",
      },
      law: "A4",
      name: "reports a scheduled cleanup after scheduling failed",
    },
  ],
  check: checkA4,
  driver: honest,
  histories,
  id: "avatar-replace.A4-answers-what-the-operations-decided",
  law: {
    authority:
      'avatar-update.server.test.ts: "should avoid every mutation when the MIME type is unsupported", "... when the bytes do not match the MIME type", "should persist a unique key and schedule the prior object\'s removal when every step succeeds", "should report a failure when the current row is absent", "should report a failure when reading the current row fails", "should report a failure when the upload fails", "should schedule the new object\'s removal and preserve the old one when the update fails", "should keep the new avatar when the update fails after the row already took the new key", "should schedule a settlement when the update fails and the row cannot be read again", "should leave the object in place when the stored key names another owner", "should answer not-scheduled without failing the new avatar when the previous object\'s removal cannot be scheduled", "should require the row to hold no key and owe no cleanup when the row held no prior avatar".',
    limits:
      "A key is the user's own when it starts with their id and /avatars/, narrower than isOwnAvatarKey, whose own tests judge it.",
    statement:
      "For every history, a call makes the store operations and schedules the jobs its earlier ones decided and answers what they decided: a rejected file answers AvatarTypeUnsupported and touches no store; a call that read no row or uploaded nothing answers AvatarUploadFailed and writes no key; a missed write schedules the new object's removal; a landed write schedules the removal of the user's own previous object and answers the new object's URL, with cleanup nothing-owed where no own previous object was left, scheduled where its job started and not-scheduled where it did not; an overtaken write schedules both removals; a write whose read-back failed schedules a settlement; every other call answers AvatarUploadFailed.",
  },
  model,
  owns: [
    "src/features/profile/avatar-update.server.ts#avatarWriter",
    "src/features/profile/avatar-update.server.ts#cleanupState",
    "src/features/profile/avatar-update.server.ts#scheduleJob",
    "src/features/profile/avatar-update.server.ts#scheduleRemovals",
    "src/features/profile/avatar-update.server.ts#scheduleSettlement",
    "src/features/profile/avatar-cleanup.server.ts#settleKeyWrite",
    "src/features/profile/avatar-cleanup.server.ts#unreferencedKeys",
    "src/features/profile/avatar-cleanup.server.ts#ownAvatarKeys",
  ],
  reached,
});
