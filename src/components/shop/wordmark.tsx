import { cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";

/** LUXE ECHO wordmark (DESIGN.md §5.5). Typeset, never redrawn. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display font-medium uppercase tracking-[0.32em] leading-none", className)}>
      {BRAND.wordmark}
    </span>
  );
}
