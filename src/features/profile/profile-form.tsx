import { useForm } from "@void/react";
import { Camera } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import type { UserWithEmail } from "@/domain/user";
import { displayName, MAX_NAME_LENGTH } from "@/domain/user";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { UserAvatar } from "@/shared/ui/user-avatar/user-avatar";
import { AVATAR_SIZE_MESSAGES, avatarSizeVerdict } from "./avatar-size.ts";
import { FieldError } from "./field-error.tsx";
import { SubmitLabel } from "./submit-label.tsx";

export const ProfileForm = ({ user }: { readonly user: UserWithEmail }) => {
  const nameId = useId();
  const avatarId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Object URL(外部リソース)の解放を表示中の previewUrl に同期する。
  useEffect(
    () => () => {
      if (previewUrl !== null) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl]
  );

  const form = useForm(
    "/profile",
    { name: user.name ?? "" },
    {
      onSuccess: () => {
        form.setData("avatar", undefined);
        setPreviewUrl(null);
        toast.success("プロフィールを保存しました");
      },
    }
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];

    if (file === undefined) {
      return;
    }

    // 選択は form.data が持つので、同じファイルを選び直しても change が届く。
    e.target.value = "";

    const verdict = avatarSizeVerdict(file.size);

    if (verdict !== "accepted") {
      toast.error(AVATAR_SIZE_MESSAGES[verdict]);

      return;
    }

    const nextPreviewUrl = URL.createObjectURL(file);
    form.setData("avatar", file);
    setPreviewUrl(nextPreviewUrl);
  };

  const name = displayName(user.name);
  const avatarUrl = previewUrl ?? user.avatarUrl;

  return (
    <form
      action={form.post}
      aria-busy={form.pending}
      className="flex flex-col gap-6"
    >
      <div className="flex items-center gap-6">
        <div className="relative">
          <UserAvatar avatarUrl={avatarUrl} name={name} size="lg" />
          <label className="absolute right-0 bottom-0 cursor-pointer rounded-full border bg-background p-2 text-foreground transition-colors before:absolute before:-inset-1.5 hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:pointer-events-none has-disabled:opacity-50">
            <Camera className="size-4" />
            <span className="sr-only">プロフィール画像を変更</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleFileChange}
              aria-describedby={`${avatarId}-error`}
              aria-invalid={form.errors.avatar !== undefined}
              disabled={form.pending}
            />
          </label>
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <p className="text-sm font-medium">プロフィール画像</p>
          {/* Two lines held while empty: the notice wraps to two in the column a
              phone leaves it, so picking an image moves nothing. */}
          <p
            aria-live="polite"
            className="min-h-10 text-sm text-muted-foreground"
          >
            {form.data.avatar !== undefined &&
              "保存すると新しい画像に変わります"}
          </p>
          <FieldError id={`${avatarId}-error`} message={form.errors.avatar} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>名前</Label>
        <Input
          id={nameId}
          name="name"
          value={form.data.name}
          onChange={(e) => {
            form.setData("name", e.target.value);
          }}
          required
          maxLength={MAX_NAME_LENGTH}
          disabled={form.pending}
          aria-describedby={`${nameId}-error`}
          aria-invalid={form.errors.name !== undefined}
        />
        <FieldError id={`${nameId}-error`} message={form.errors.name} />
      </div>

      {form.error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {form.error.message}
        </p>
      )}

      <Button
        type="submit"
        disabled={form.pending}
        className="w-full cursor-pointer"
      >
        <SubmitLabel isPending={form.pending} />
      </Button>
    </form>
  );
};
