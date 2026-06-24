import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.14em]",
  {
    variants: {
      variant: {
        default: "border-blue-300/35 bg-blue-500/12 text-blue-100",
        cyan: "border-cyan-300/35 bg-cyan-500/12 text-cyan-100",
        green: "border-lime-300/35 bg-lime-500/12 text-lime-100",
        muted: "border-slate-600/50 bg-slate-800/65 text-slate-300",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
