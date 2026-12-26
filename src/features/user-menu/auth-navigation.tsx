import { Link } from "@void/react";
import type { UserWithEmail } from "@/domain/user";
import { Button } from "@/shared/ui/button";
import { UserMenu } from "./user-menu.tsx";

export const AuthNavigation = ({
  user,
}: {
  readonly user: UserWithEmail | null;
}) => {
  if (user !== null) {
    return <UserMenu user={user} />;
  }

  return (
    <Button asChild variant="outline" size="sm" className="min-h-11">
      <Link href="/login">サインイン</Link>
    </Button>
  );
};
