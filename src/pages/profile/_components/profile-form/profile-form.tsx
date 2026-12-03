import { useForm } from "@void/react";
import { Camera } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/entities/user/components/user-avatar";
import type { UserWithEmail } from "@/entities/user/model/user";
import { displayName, MAX_NAME_LENGTH } from "@/entities/user/model/user";
import {
  avatarSizeVerdict,
  MAX_AVATAR_MEGABYTES,
} from "@/shared/lib/storage/avatar-validation";
import type { AvatarSizeRejection } from "@/shared/lib/storage/avatar-validation";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { FieldError } from "./field-error.tsx";
import { SubmitLabel } from "./submit-label.tsx";

const AVATAR_SIZE_TOASTS = {
  empty: "That file is empty. Please select another one.",
  "too-large": `Please keep file size under ${MAX_AVATAR_MEGABYTES}MB`,
} satisfies Record<AvatarSizeRejection, string>;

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
        toast.success("Profile updated successfully");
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
      toast.error(AVATAR_SIZE_TOASTS[verdict]);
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
          <label className="absolute right-0 bottom-0 cursor-pointer rounded-full border bg-primary p-2 text-primary-foreground transition-transform before:absolute before:-inset-1.5 hover:scale-110 active:scale-100 has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:pointer-events-none has-disabled:opacity-50">
            <Camera className="size-4" />
            <span className="sr-only">Change profile image</span>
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
        <div className="flex flex-1 flex-col gap-2">
          <div>
            <p className="text-sm font-medium">Profile Image</p>
            <p className="text-sm text-muted-foreground">
              {`Click to change image (max ${MAX_AVATAR_MEGABYTES}MB)`}
            </p>
          </div>
          {form.data.avatar !== undefined && (
            <p className="text-xs text-muted-foreground">
              New image selected. Click &quot;Update Profile&quot; to save.
            </p>
          )}
          <FieldError id={`${avatarId}-error`} message={form.errors.avatar} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          name="name"
          placeholder="Enter your name"
          value={form.data.name}
          onChange={(e) => {
            form.setData("name", e.target.value);
          }}
          required
          maxLength={MAX_NAME_LENGTH}
          disabled={form.pending}
          aria-describedby={`${nameId}-description ${nameId}-error`}
          aria-invalid={form.errors.name !== undefined}
        />
        <p
          id={`${nameId}-description`}
          className="text-sm text-muted-foreground"
        >
          The name displayed on your profile
        </p>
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
