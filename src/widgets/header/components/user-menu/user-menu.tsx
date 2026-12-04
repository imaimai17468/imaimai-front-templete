import { Link } from "@void/react";
import { User as UserIcon } from "lucide-react";
import { UserAvatar } from "@/entities/user/components/user-avatar";
import { displayName } from "@/entities/user/model/user";
import type { UserWithEmail } from "@/entities/user/model/user";
import { SignOutItem } from "@/features/sign-out/components/sign-out-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export const UserMenu = ({ user }: { readonly user: UserWithEmail }) => {
  const name = displayName(user.name);
  const { avatarUrl, email } = user;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${name} のアカウントメニュー`}
          className="cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          <UserAvatar avatarUrl={avatarUrl} name={name} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" sideOffset={16}>
        <DropdownMenuLabel>
          <div className="flex flex-col gap-1">
            <p className="text-sm leading-none font-medium">{name}</p>
            {email && (
              <p className="text-xs leading-none font-normal text-muted-foreground">
                {email}
              </p>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile" className="cursor-pointer">
            <UserIcon className="size-4" />
            <span>Profile</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <SignOutItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
