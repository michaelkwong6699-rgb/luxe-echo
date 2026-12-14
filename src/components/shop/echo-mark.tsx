import { cn } from "@/lib/utils";

/** Secondary mark: two offset hairline rings — the "echo" (DESIGN.md §5.5). */
export function EchoMark({ className, strokeWidth = 1 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 64 40" aria-hidden className={cn("h-10 w-16", className)} fill="none" stroke="currentColor" strokeWidth={strokeWidth}>
      <circle cx="24" cy="20" r="16" />
      <circle cx="40" cy="20" r="16" />
    </svg>
  );
}
