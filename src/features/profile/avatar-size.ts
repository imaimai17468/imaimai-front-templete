/**
 * Upload size ceiling in the megabytes every size message shows, so a message
 * cannot drift from the limit it reports. A megabyte here is 1024 × 1024
 * bytes.
 */
export const MAX_AVATAR_MEGABYTES = 5;

/**
 * The same ceiling in bytes, which `avatarSizeVerdict` compares a file's size
 * against. Exported so the client-side pre-check and the server-side validator
 * read the same number — a duplicated literal is how the two limits drift
 * apart.
 */
export const MAX_AVATAR_BYTES = MAX_AVATAR_MEGABYTES * 1024 * 1024;

/** Why an upload's byte length is unacceptable. */
export type AvatarSizeRejection = "empty" | "too-large";

/**
 * What the reader is told for each rejection, read by the client pre-check's
 * toast and the server's validator alike, so a size refused in either place is
 * worded the same.
 */
export const AVATAR_SIZE_MESSAGES = {
  empty: "ファイルが空です。別の画像を選んでください。",
  "too-large": `${MAX_AVATAR_MEGABYTES}MB 以下の画像を選んでください`,
} satisfies Record<AvatarSizeRejection, string>;

/** An upload's byte length is either `"accepted"` or the reason it is rejected. */
export type AvatarSizeVerdict = "accepted" | AvatarSizeRejection;

/**
 * Classifies an upload's byte length as `"accepted"` or an
 * `AvatarSizeRejection`. The rejection is a reason rather than a boolean so
 * callers can keep distinct messages ("no file selected" vs "too large"), and so
 * a future limit (per-plan ceilings, minimum dimensions) can extend
 * `AvatarSizeRejection`.
 *
 * The server is the enforcing caller; the client pre-check only spares the user
 * a doomed upload.
 */
export const avatarSizeVerdict = (size: number): AvatarSizeVerdict => {
  if (size <= 0) {
    return "empty";
  }

  if (size > MAX_AVATAR_BYTES) {
    return "too-large";
  }

  return "accepted";
};
