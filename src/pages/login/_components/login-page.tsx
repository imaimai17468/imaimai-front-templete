import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";
import { PageTitle } from "@/shared/ui/page-title/page-title";
import { SignInButton } from "./sign-in-button.tsx";

export const LoginPage = ({
  signInFailed,
}: {
  readonly signInFailed: boolean;
}) => (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 px-4">
    <PageTitle>Sign In</PageTitle>
    {signInFailed && (
      <Alert variant="destructive" className="max-w-md">
        <AlertTriangle />
        <AlertTitle>Sign-in failed</AlertTitle>
        <AlertDescription>Please try again.</AlertDescription>
      </Alert>
    )}
    <SignInButton />
  </div>
);
