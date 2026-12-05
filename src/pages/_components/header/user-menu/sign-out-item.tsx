import { LogOut } from "lucide-react";
import { endSession } from "@/shared/infrastructure/auth/client";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";

const handleSignOut = (): Promise<void> =>
  endSession().then(() => {
    window.location.reload();
  });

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
    <span>Log out</span>
  </DropdownMenuItem>
);
