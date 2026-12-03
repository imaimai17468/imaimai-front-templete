import { useShared } from "@void/react";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/shared/components/theme-provider/theme-provider";
import { Toaster } from "@/shared/ui/sonner";
import { TooltipProvider } from "@/shared/ui/tooltip";
import { Header } from "@/widgets/header/components/header";
import "@/styles.css";

if (import.meta.env.DEV && !import.meta.env.SSR) {
  void import("react-grab");
}

export const RootLayout = ({ children }: { readonly children: ReactNode }) => {
  const { currentUser } = useShared();
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <TooltipProvider>
        <div className="flex min-h-dvh flex-col gap-16 antialiased">
          <Header user={currentUser} />
          <main className="flex w-full flex-1 justify-center px-6 md:px-4">
            <div className="container">{children}</div>
          </main>
        </div>
        <Toaster richColors position="top-center" />
      </TooltipProvider>
    </ThemeProvider>
  );
};
