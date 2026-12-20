import type { Metadata } from "next";
import Replay from "./Replay";
import "./demo.css";

export const metadata: Metadata = {
  title: "Blackbox · The rejected coupon",
  description:
    "Follow a recorded Sentry incident through an Entire checkpoint, voice transcription, and GPT-6 Luna investigation. No sign-in required.",
};
export default function DemoPage() {
  return <Replay />;
}
