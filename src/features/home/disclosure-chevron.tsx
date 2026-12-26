import { ChevronDown } from "lucide-react";

/**
 * The classes every `<summary>` on this page takes: a 44px hit area, the focus
 * ring, and a gap for the chevron beside its label. The `<summary>` element
 * itself stays in each `<details>`, where the browser and the lint rule look
 * for it as the first child.
 */
export const DISCLOSURE_SUMMARY_CLASS =
  "-mx-2 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** The arrow beside a summary's label, turned up while its `<details>` is open. */
export const DisclosureChevron = () => (
  <ChevronDown
    aria-hidden
    className="size-4 group-open:rotate-180 motion-safe:transition-transform"
  />
);
