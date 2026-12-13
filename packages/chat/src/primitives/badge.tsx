
import { cva, } from "class-variance-authority";

/** The badge classes: `default`, `secondary`, `destructive`, `outline`. */
export const badgeVariants = cva(
  "wa:inline-flex wa:h-5 wa:w-fit wa:shrink-0 wa:items-center wa:justify-center wa:gap-1 wa:overflow-hidden wa:rounded-pill wa:border wa:border-transparent wa:px-2 wa:py-0.5 wa:text-xs wa:font-medium wa:whitespace-nowrap wa:[&>svg]:pointer-events-none wa:[&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "wa:bg-primary wa:text-primary-foreground",
        secondary: "wa:bg-secondary wa:text-secondary-foreground",
        destructive: "wa:bg-error-background wa:text-destructive",
        outline: "wa:border-border wa:text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);
