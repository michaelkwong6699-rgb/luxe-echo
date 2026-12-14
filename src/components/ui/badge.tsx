import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("label-caps inline-flex items-center rounded-full border border-current/30 px-3 py-1 text-[10px]", className)}
      {...props}
    />
  );
}
