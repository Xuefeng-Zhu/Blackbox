import type { Metadata } from "next";
import Home from "./home";

export const metadata: Metadata = {
  title: "Blackbox · Investigate incidents by voice",
  description:
    "Trace a Sentry error to the code and AI coding session behind it, ask questions by voice, hand off ownership and check a candidate fix in an isolated Daytona sandbox. Open the public demo without signing in.",
  openGraph: {
    title: "Blackbox · Investigate incidents by voice",
    description:
      "From a Sentry event to code evidence, team handoffs and sandbox checks. Public demo, no sign-in required.",
    type: "website",
  },
};
export default function Page() {
  return <Home />;
}
