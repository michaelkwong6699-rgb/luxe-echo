import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "label-caps inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-none transition-colors duration-[var(--dur)] ease-luxe disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper hover:bg-ink-80",
        outline: "border border-ink text-ink hover:bg-ink hover:text-paper",
        inverse: "bg-night-ink text-night hover:bg-paper",
        "outline-inverse": "border border-night-ink/60 text-night-ink hover:border-night-ink hover:bg-night-ink hover:text-night",
        link: "link-hair px-0 text-ink",
        ghost: "text-ink hover:text-ink-60",
      },
      size: {
        md: "h-12 px-8",
        lg: "h-14 px-10",
        sm: "h-10 px-5",
        icon: "size-10 p-0",
        bare: "",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };
