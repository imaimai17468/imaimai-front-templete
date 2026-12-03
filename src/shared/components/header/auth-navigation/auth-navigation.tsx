import { Link } from "@void/react";
import type { UserWithEmail } from "@/shared/entities/user/user";
import { Button } from "@/shared/ui/button";
import { UserMenu } from "../user-menu/user-menu.tsx";

export const AuthNavigation = ({
  user,
}: {
  readonly user: UserWithEmail | null;
}) => {
  if (user !== null) {
    return <UserMenu user={user} />;
  }

  return (
    <Button asChild size="sm" className="min-h-11">
      <Link href="/login">Sign In</Link>
    </Button>
  );
};
