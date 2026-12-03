import { action } from "@void/react";
import { Camera } from "lucide-react";
import { useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import {
  avatarSizeVerdict,
  MAX_AVATAR_MEGABYTES,
} from "@/lib/storage/avatar-validation";
import type { AvatarSizeRejection } from "@/lib/storage/avatar-validation";
import { UserAvatar } from "@/shared/components/user-avatar/user-avatar";
import type { UserWithEmail } from "@/shared/entities/user/user";
import { displayName } from "@/shared/entities/user/user";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
  CLEAR,
  profileData,
  saveStateFrom,
  shownName,
  textField,
} from "./profile-submission.ts";
import type { SaveState } from "./profile-submission.ts";
import { SubmitLabel } from "./submit-label.tsx";

const AVATAR_SIZE_TOASTS = {
  empty: "That file is empty. Please select another one.",
  "too-large": `Please keep file size under ${MAX_AVATAR_MEGABYTES}MB`,
} satisfies Record<AvatarSizeRejection, string>;

export const ProfileForm = ({ user }: { readonly user: UserWithEmail }) => {
  const nameId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // Object URL(外部リソース)の解放を表示中の previewUrl に同期する。
  useEffect(
    () => () => {
      if (previewUrl !== null) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl]
  );

  const [saveState, submitProfile, isPending] = useActionState(
    (_previous: SaveState, form: FormData): Promise<SaveState> => {
      const name = textField(form.get("name"));
      return action("/profile", { data: profileData(name, pendingFile) }).then(
        (result) => {
          const next = saveStateFrom(result, name);
          if (next.status === "clear") {
            setPendingFile(null);
            setPreviewUrl(null);
            toast.success("Profile updated successfully");
          }
          return next;
        }
      );
    },
    CLEAR
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file === undefined) {
      return;
    }
    // 選択は pendingFile が持つので、同じファイルを選び直しても change が届く。
    e.target.value = "";

    const verdict = avatarSizeVerdict(file.size);
    if (verdict !== "accepted") {
      toast.error(AVATAR_SIZE_TOASTS[verdict]);
      return;
    }

    const nextPreviewUrl = URL.createObjectURL(file);
    setPendingFile(file);
    setPreviewUrl(nextPreviewUrl);
  };

  const name = displayName(user.name);
  const avatarUrl = previewUrl ?? user.avatarUrl;

  return (
    <form action={submitProfile} className="flex flex-col gap-6">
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
              disabled={isPending}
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
          {pendingFile !== null && (
            <p className="text-xs text-muted-foreground">
              New image selected. Click &quot;Update Profile&quot; to save.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          name="name"
          placeholder="Enter your name"
          defaultValue={shownName(saveState, user.name ?? "")}
          required
          maxLength={50}
          disabled={isPending}
          aria-describedby={`${nameId}-description`}
        />
        <p
          id={`${nameId}-description`}
          className="text-sm text-muted-foreground"
        >
          The name displayed on your profile
        </p>
      </div>

      {saveState.status === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          {saveState.message}
        </p>
      )}

      <Button
        type="submit"
        disabled={isPending}
        className="w-full cursor-pointer"
      >
        <SubmitLabel isPending={isPending} />
      </Button>
    </form>
  );
};
