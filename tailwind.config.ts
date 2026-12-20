import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

// Semantic tokens live as HSL channels in app/globals.css (shadcn/ui
// convention), so `bg-primary/90` and friends work in Tailwind v3.
const token = (name: string) => "hsl(var(--" + name + ") / <alpha-value>)";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: token("border"),
        input: token("input"),
        ring: token("ring"),
        canvas: token("canvas"),
        background: token("background"),
        foreground: token("foreground"),
        primary: {
          DEFAULT: token("primary"),
          foreground: token("primary-foreground"),
        },
        secondary: {
          DEFAULT: token("secondary"),
          foreground: token("secondary-foreground"),
        },
        destructive: {
          DEFAULT: token("destructive"),
          foreground: token("destructive-foreground"),
        },
        muted: {
          DEFAULT: token("muted"),
          foreground: token("muted-foreground"),
        },
        accent: {
          DEFAULT: token("accent"),
          foreground: token("accent-foreground"),
        },
        popover: {
          DEFAULT: token("popover"),
          foreground: token("popover-foreground"),
        },
        card: {
          DEFAULT: token("card"),
          foreground: token("card-foreground"),
        },
        // Blackbox orange: actions, selection and the logo slash.
        brand: {
          DEFAULT: token("brand"),
          foreground: token("brand-foreground"),
          soft: token("brand-soft"),
          ink: token("brand-ink"),
        },
        success: {
          DEFAULT: token("success"),
          foreground: token("success-foreground"),
          soft: token("success-soft"),
        },
        // Triage statuses.
        status: {
          open: token("status-open"),
          "open-soft": token("status-open-soft"),
          investigating: token("status-investigating"),
          "investigating-soft": token("status-investigating-soft"),
          mitigated: token("status-mitigated"),
          "mitigated-soft": token("status-mitigated-soft"),
          resolved: token("success"),
          "resolved-soft": token("success-soft"),
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["var(--sans)", "Arial", "sans-serif"],
        mono: ["var(--mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [animate],
};
export default config;
