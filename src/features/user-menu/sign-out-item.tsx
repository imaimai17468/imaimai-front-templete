import { LogOut } from "lucide-react";
import { endSession } from "@/shared/infrastructure/auth/client";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";

const reloadPage = (): void => {
  window.location.reload();
};

const handleSignOut = (): Promise<void> => endSession().then(reloadPage);

/** The menu item that ends the session and reloads the page signed out. */
export const SignOutItem = () => (
  <DropdownMenuItem
    variant="destructive"
    className="cursor-pointer"
    onClick={() => {
      void handleSignOut();
    }}
  >
    <LogOut className="size-4" />
    <span>サインアウト</span>
  </DropdownMenuItem>
);
