import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
const sans = Geist({ variable: "--sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--mono", subsets: ["latin"] });
export const metadata: Metadata = {
  title: "Blackbox · Incident investigation",
  description:
    "Trace production errors back to AI-assisted changes and test your hypothesis.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={sans.variable + " " + mono.variable}>{children}</body>
    </html>
  );
}
