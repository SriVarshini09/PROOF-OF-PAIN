import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Proof of Pain — Commercial Demand & Buyer-Intent Engine",
  description:
    "Verify commercial demand from public non-social buyer venues with verbatim quote verification, budget-proof scoring, and deterministic Go/Maybe/Rethink verdicts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
