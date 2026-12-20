import type { Metadata } from "next";
import Home from "./home";
const title = "Blackbox · From alert to handoff";
const description =
  "Incident response for SRE teams. Trace a Sentry issue to the release, reproduce the failure and test a fix in a sandbox. Hand the next engineer the evidence in one report. Open the public demo without signing in.";
const share =
  "Trace a Sentry issue to the release, test a fix in a sandbox and hand off the evidence in one report. Public demo, no sign-in required.";
export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description: share,
    siteName: "Blackbox",
    type: "website",
  },
  twitter: {
    card: "summary",
    title,
    description: share,
  },
};
export default function Page() {
  return <Home />;
}
