import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// A span, so badges can sit inside buttons and headings.
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors [&_svg]:pointer-events-none [&_svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground",
        outline: "text-foreground",
        brand: "border-transparent bg-status-open-soft text-status-open",
        success: "border-transparent bg-success-soft text-success",
        muted: "border-transparent bg-muted text-foreground/80",
        open: "border-transparent bg-status-open-soft text-status-open",
        investigating:
          "border-transparent bg-status-investigating-soft text-status-investigating",
        mitigated:
          "border-transparent bg-status-mitigated-soft text-status-mitigated",
        resolved:
          "border-transparent bg-status-resolved-soft text-status-resolved",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
