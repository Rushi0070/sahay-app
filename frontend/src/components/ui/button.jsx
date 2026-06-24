"use client";

import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/60 disabled:pointer-events-none disabled:opacity-55",
  {
    variants: {
      variant: {
        primary:
          "border border-blue-300/45 bg-gradient-to-br from-blue-600/90 via-blue-500/85 to-cyan-500/80 text-blue-50 shadow-[0_12px_30px_rgba(45,98,255,0.35)] hover:brightness-110",
        secondary:
          "border border-slate-700/60 bg-slate-900/75 text-slate-200 hover:border-slate-500/70 hover:bg-slate-800/75",
        ghost:
          "border border-transparent bg-transparent text-slate-300 hover:border-slate-700/60 hover:bg-slate-900/65 hover:text-slate-100",
      },
      size: {
        sm: "h-8 px-3",
        md: "h-10 px-4",
        lg: "h-11 px-5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

const Button = React.forwardRef(({ className, variant, size, ...props }, ref) => (
  <button
    ref={ref}
    className={cn(buttonVariants({ variant, size, className }))}
    {...props}
  />
));

Button.displayName = "Button";

export { Button, buttonVariants };
