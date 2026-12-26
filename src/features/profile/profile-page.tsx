import type { UserWithEmail } from "@/domain/user";
import { PageTitle } from "@/shared/ui/page-title/page-title";
import { ProfileForm } from "./profile-form.tsx";

export const ProfilePage = ({ user }: { readonly user: UserWithEmail }) => (
  <div className="mx-auto flex w-full max-w-md flex-col gap-8 pb-16">
    <PageTitle>プロフィール</PageTitle>
    <ProfileForm user={user} />
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">メールアドレス</p>
      <p>{user.email}</p>
    </div>
  </div>
);
