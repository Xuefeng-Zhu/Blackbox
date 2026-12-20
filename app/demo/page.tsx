import type { Metadata } from "next";
import Replay from "./Replay";
import "./demo.css";

export const metadata: Metadata = {
  title: "Blackbox · The rejected coupon",
  description:
    "Ask GPT-6 Luna about a captured coupon error, trace its release to an Entire checkpoint and compare three coupon inputs. No sign-in required.",
};
export default function DemoPage() {
  return <Replay />;
}
