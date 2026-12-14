import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={cn(
        "h-12 w-full rounded-none border-0 border-b border-current/40 bg-transparent px-0 text-[15px] placeholder:text-current/40",
        "transition-colors duration-[var(--dur)] focus:border-current focus:outline-none focus-visible:outline-none",
        "aria-[invalid=true]:border-danger",
        className,
      )}
      {...props}
    />
  );
}
