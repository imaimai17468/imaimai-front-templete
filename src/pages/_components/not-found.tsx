import { Link } from "@void/react";
import { PageTitle } from "@/shared/ui/page-title/page-title";

export const NotFound = () => (
  <div className="flex flex-col items-start gap-3">
    <PageTitle>ページが見つかりません</PageTitle>
    <Link
      href="/"
      className="-mx-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      ホームに戻る
    </Link>
  </div>
);
