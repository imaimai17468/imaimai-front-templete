import { describe, expect, it, vi } from "@effect/vitest";
import { Array, Effect, Layer, String, pipe } from "effect";
import { CurrentUserReader } from "@/data/user/read";
import type { CurrentUser } from "@/data/user/read";
import type { UserWithEmail } from "@/domain/user";
import { ABSENT_FIELD } from "@/shared/testing/absent-field";
import { validateStandard } from "@/shared/testing/standard-schema";
import { MAX_AVATAR_BYTES, MAX_AVATAR_MEGABYTES } from "./avatar-size.ts";
import { AvatarUploadFailed, AvatarWriter } from "./avatar-update.server.ts";
import {
  ProfileFormSchema,
  submitProfileResult,
} from "./save-profile.server.ts";
import { ProfileWriter, UserNames } from "./update.server.ts";

const pngFile = (byteLength: number) =>
  new File([new Uint8Array(byteLength)], "a.png", { type: "image/png" });

const issueMessages = (input: {
  readonly avatar?: File | string;
  readonly name: string;
}) =>
  Effect.promise(() => validateStandard(ProfileFormSchema, input)).pipe(
    Effect.map((result) =>
      pipe(
        result.issues ?? [],
        Array.map(({ message }) => message)
      )
    )
  );

describe("the profile form", () => {
  it("should return the name alone when no avatar was picked", () =>
    expect(
      validateStandard(ProfileFormSchema, { name: "Updated User" })
    ).resolves.toStrictEqual({
      value: { name: "Updated User" },
    }));

  it("should return the file beside the name when the avatar size is acceptable", () => {
    const avatar = pngFile(1);

    return expect(
      validateStandard(ProfileFormSchema, { avatar, name: "Updated User" })
    ).resolves.toStrictEqual({ value: { avatar, name: "Updated User" } });
  });

  it.effect.each([
    ["empty", "", "名前を入力してください"],
    [
      "over 50 characters",
      String.repeat(51)("a"),
      "名前は 50 文字以内にしてください",
    ],
  ] satisfies [string, string, string][])(
    "should reject when the name is %s",
    ([_label, name, message]) =>
      Effect.gen(function* () {
        const messages = yield* issueMessages({ name });

        expect(messages).toStrictEqual([message]);
      })
  );

  it.effect.each([
    ["not a File", "a.png", "画像が選ばれていません"],
    ["empty", pngFile(0), "ファイルが空です。別の画像を選んでください。"],
    [
      "over the size limit",
      pngFile(MAX_AVATAR_BYTES + 1),
      `${MAX_AVATAR_MEGABYTES}MB 以下の画像を選んでください`,
    ],
  ] satisfies [string, File | string, string][])(
    "should reject when the avatar is %s",
    ([_label, avatar, message]) =>
      Effect.gen(function* () {
        const messages = yield* issueMessages({ avatar, name: "Updated User" });

        expect(messages).toStrictEqual([message]);
      })
  );
});

const AVATAR = pngFile(1);

const SIGNED_IN_USER = {
  avatarUrl: ABSENT_FIELD,
  createdAt: "2026-08-13T00:00:00Z",
  email: "user-1@example.com",
  id: "user-1",
  name: "New Name",
  updatedAt: "2026-08-13T00:00:00Z",
} satisfies UserWithEmail;

const ANSWERS = {
  failed: (message: string) => ({ answered: "failed", message }),
  saved: (currentUser: CurrentUser) => ({ answered: "saved", currentUser }),
};

const makeFakes = () => {
  const setName = vi.fn<UserNames["Service"]["set"]>();
  const replaceAvatar = vi.fn<AvatarWriter["Service"]["replace"]>();
  setName.mockReturnValue(Effect.succeed(1));
  replaceAvatar.mockReturnValue(
    Effect.succeed({ avatarUrl: "/api/avatars?key=new", cleanup: "scheduled" })
  );

  const reader = Layer.succeed(
    CurrentUserReader,
    CurrentUserReader.of({ read: Effect.succeedSome(SIGNED_IN_USER) })
  );

  const layer = Layer.mergeAll(
    ProfileWriter.layerNoDeps.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(
            AvatarWriter,
            AvatarWriter.of({ replace: replaceAvatar })
          ),
          reader,
          Layer.succeed(UserNames, UserNames.of({ set: setName }))
        )
      )
    ),
    reader
  );

  return {
    replaceAvatar,
    setName,
    submit: (fields: Parameters<typeof submitProfileResult>[0]) =>
      submitProfileResult(fields, ANSWERS).pipe(Effect.provide(layer)),
  };
};

describe(submitProfileResult, () => {
  it.effect(
    "should save the name and answer with the caller read after the write when no avatar was picked",
    () =>
      Effect.gen(function* () {
        const { replaceAvatar, setName, submit } = makeFakes();

        const answer = yield* submit({ name: "New Name" });

        expect({
          answer,
          avatarCalls: replaceAvatar.mock.calls.length,
          names: pipe(
            setName.mock.calls,
            Array.map(([, name]) => name)
          ),
        }).toStrictEqual({
          answer: { answered: "saved", currentUser: SIGNED_IN_USER },
          avatarCalls: 0,
          names: ["New Name"],
        });
      })
  );

  it.effect(
    "should save the name after the avatar when the upload succeeds",
    () =>
      Effect.gen(function* () {
        const { replaceAvatar, setName, submit } = makeFakes();

        const answer = yield* submit({ avatar: AVATAR, name: "New Name" });

        expect({
          answer,
          avatars: pipe(
            replaceAvatar.mock.calls,
            Array.map(([, file]) => file)
          ),
          names: pipe(
            setName.mock.calls,
            Array.map(([, name]) => name)
          ),
        }).toStrictEqual({
          answer: { answered: "saved", currentUser: SIGNED_IN_USER },
          avatars: [AVATAR],
          names: ["New Name"],
        });
      })
  );

  it.effect(
    "should answer the upload's failure with the name already saved when the avatar is rejected",
    () =>
      Effect.gen(function* () {
        const { replaceAvatar, setName, submit } = makeFakes();
        replaceAvatar.mockReturnValue(Effect.fail(AvatarUploadFailed.make()));

        const answer = yield* submit({ avatar: AVATAR, name: "New Name" });

        expect({ answer, names: setName.mock.calls.length }).toStrictEqual({
          answer: {
            answered: "failed",
            message: "画像をアップロードできませんでした",
          },
          names: 1,
        });
      })
  );

  it.effect(
    "should answer the name's failure and leave the avatar unstored when the name write touches no row",
    () =>
      Effect.gen(function* () {
        const { replaceAvatar, setName, submit } = makeFakes();
        setName.mockReturnValue(Effect.succeed(0));

        const answer = yield* submit({ avatar: AVATAR, name: "New Name" });

        expect({
          answer,
          avatarCalls: replaceAvatar.mock.calls.length,
        }).toStrictEqual({
          answer: {
            answered: "failed",
            message: "プロフィールを保存できませんでした",
          },
          avatarCalls: 0,
        });
      })
  );
});
