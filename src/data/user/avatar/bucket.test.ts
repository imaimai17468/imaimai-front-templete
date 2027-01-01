import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Record } from "effect";
import { AvatarObject, avatarObjectFrom } from "./bucket.ts";

const bodyOf = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });

const served = (response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.map((body) => ({
      body,
      headers: Record.fromEntries(response.headers),
      status: response.status,
    }))
  );

describe("AvatarObject.response", () => {
  it.effect(
    "should keep the image type, nosniff and a closed policy when the bytes read as HTML",
    () =>
      Effect.gen(function* () {
        // Arrange
        const avatar = new AvatarObject(bodyOf("<html>"), "image/png");

        // Act
        const received = yield* served(avatar.response());

        // Assert
        expect(received).toStrictEqual({
          body: "<html>",
          headers: {
            "cache-control": "private, max-age=31536000, immutable",
            "content-security-policy": "default-src 'none'",
            "content-type": "image/png",
            "x-content-type-options": "nosniff",
          },
          status: 200,
        });
      })
  );
});

describe(avatarObjectFrom, () => {
  it.each([
    ["user-1/avatars/123e4567-e89b-42d3-a456-426614174000.webp", "image/webp"],
    ["user-1/avatar.JPEG", "image/jpeg"],
  ])(
    "should serve the object as the type its key's extension names when the key is %s",
    (key, contentType) => {
      // Arrange
      const body = bodyOf("avatar");

      // Act
      const type = Option.map(avatarObjectFrom(key, body), (avatar) =>
        avatar.response().headers.get("Content-Type")
      );

      // Assert
      expect(type).toStrictEqual(Option.some(contentType));
    }
  );

  it.each(["user-1/avatar.html", "../user-1/avatar.png"])(
    "should serve nothing when the key %s names no avatar",
    (key) => {
      // Arrange
      const body = bodyOf("avatar");

      // Act
      const avatar = avatarObjectFrom(key, body);

      // Assert
      expect(avatar).toStrictEqual(Option.none());
    }
  );
});
