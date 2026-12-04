import { Effect, Layer, Option, Schema } from "effect";
import { UpdateUserSchema } from "@/shared/entities/user/user";
import { makeRunHandler } from "@/shared/gateway/runtime";
import {
  CurrentUserReader,
  currentUserOrNull,
  readCurrentUser,
} from "@/shared/gateway/user/read";
import type { CurrentUser } from "@/shared/gateway/user/read";
import {
  ProfileWriter,
  updateProfileResult,
  uploadAvatarResult,
} from "@/shared/gateway/user/update";
import type {
  UpdateProfileResult,
  UploadAvatarResult,
} from "@/shared/gateway/user/update";
import {
  avatarSizeVerdict,
  MAX_AVATAR_MEGABYTES,
} from "@/shared/lib/avatar-validation";
import type { AvatarSizeRejection } from "@/shared/lib/avatar-validation";

const AVATAR_REJECTION_MESSAGES = {
  empty: "No file selected",
  "too-large": `Avatar must be ${MAX_AVATAR_MEGABYTES}MB or smaller`,
} satisfies Record<AvatarSizeRejection, string>;

const rejectsFor = (rejection: AvatarSizeRejection) =>
  Schema.makeFilter<File>(
    (file) => avatarSizeVerdict(file.size) !== rejection,
    {
      message: AVATAR_REJECTION_MESSAGES[rejection],
    }
  );

// Checked here, not only in the browser: the page action is reachable by any
// same-origin POST, so a client-side ceiling alone bounds nothing.
const AvatarFileSchema = Schema.declare<File>(
  (input): input is File => input instanceof File,
  { message: AVATAR_REJECTION_MESSAGES.empty }
).check(rejectsFor("empty"), rejectsFor("too-large"));

/**
 * The fields the profile action takes: the name, and a new avatar when one was
 * picked. Void parses a JSON body and a multipart one alike before this runs.
 */
export const ProfileFormSchema = Schema.toStandardSchemaV1(
  Schema.Struct({
    ...UpdateUserSchema.fields,
    avatar: Schema.optionalKey(AvatarFileSchema),
  })
);

export type ProfileFormFields = typeof ProfileFormSchema.Type;

/** The upload's failure, or the name write that preceded a stored avatar. */
const afterUpload = (
  uploaded: UploadAvatarResult,
  named: UpdateProfileResult
): UpdateProfileResult => {
  if (uploaded.status === "failed") {
    return { message: uploaded.message, status: "failed" };
  }
  return named;
};

const uploadAfterName = (
  named: UpdateProfileResult,
  avatar: Option.Option<File>
) => {
  if (named.status === "failed") {
    return Effect.succeed(named);
  }
  return Option.match(avatar, {
    onNone: () => Effect.succeed(named),
    onSome: (file) =>
      uploadAvatarResult(file).pipe(
        Effect.map((uploaded) => afterUpload(uploaded, named))
      ),
  });
};

/**
 * Runs one profile save: the name first, then the avatar. A failed name write
 * stores nothing, and a failed upload leaves the picked file unsaved, so the
 * file the form still holds is the one to send again either way.
 */
const saveFields = ({ avatar, ...data }: ProfileFormFields) =>
  updateProfileResult(data).pipe(
    Effect.flatMap((named) =>
      uploadAfterName(named, Option.fromUndefinedOr(avatar))
    )
  );

/** What a page answers for each way a profile save can end. */
export interface ProfileSaveAnswers<Failed, Saved> {
  readonly failed: (message: string) => Failed;
  /** Takes the caller as the write left them, for the page the save renders. */
  readonly saved: (currentUser: CurrentUser) => Saved;
}

const answerSaved = <Failed, Saved>(
  saved: UpdateProfileResult,
  answers: ProfileSaveAnswers<Failed, Saved>
) => {
  if (saved.status === "failed") {
    return Effect.succeed<Failed | Saved>(answers.failed(saved.message));
  }
  return readCurrentUser.pipe(
    Effect.map((user): Failed | Saved => answers.saved(currentUserOrNull(user)))
  );
};

/**
 * Saves the posted profile and hands the outcome to `answers`: the failure's
 * message, or the caller read again after the write.
 */
export const submitProfileResult = <Failed, Saved>(
  fields: ProfileFormFields,
  answers: ProfileSaveAnswers<Failed, Saved>
) =>
  saveFields(fields).pipe(
    Effect.flatMap((saved) => answerSaved(saved, answers))
  );

const runSubmitHandler = makeRunHandler(
  Layer.mergeAll(ProfileWriter.layer, CurrentUserReader.layer)
);

/** `submitProfileResult` for the request being handled. */
export const submitProfile = <Failed, Saved>(
  fields: ProfileFormFields,
  answers: ProfileSaveAnswers<Failed, Saved>
): Promise<Failed | Saved> =>
  runSubmitHandler(submitProfileResult(fields, answers));
