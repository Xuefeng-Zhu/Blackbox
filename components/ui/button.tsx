import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Icons mark their side with data-icon="inline-start" | "inline-end", which
// tightens the padding on that side.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-[550] tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-sm hover:bg-primary/85",
        brand:
          "bg-brand text-brand-foreground shadow-sm hover:bg-brand/90",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        soft: "bg-brand-soft text-brand-ink hover:bg-status-open-soft",
        success:
          "bg-success text-success-foreground shadow-sm hover:bg-success/90",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "h-auto px-0 py-0 font-semibold text-brand-ink underline-offset-2 hover:underline",
      },
      size: {
        default:
          "h-10 px-4 has-[>[data-icon=inline-start]]:pl-3.5 has-[>[data-icon=inline-end]]:pr-3.5",
        sm: "h-8 gap-1.5 px-3 text-[13px] has-[>[data-icon=inline-start]]:pl-2.5 has-[>[data-icon=inline-end]]:pr-2.5",
        xs: "h-7 gap-1 rounded-md px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 px-6 text-base",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-xs": "size-7 rounded-md",
        // Text-sized, for links and actions inside running text.
        inline: "h-auto gap-1 p-0",
      },
    },
    compoundVariants: [
      { variant: "link", size: "default", className: "h-auto px-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
