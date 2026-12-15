import type { Metadata } from "next";
import { getAppBaseUrl } from "@/lib/seo";
import "./globals.css";

const SITE_TITLE = "Proof of Pain — Commercial Demand & Buyer-Intent Engine";
const SITE_DESCRIPTION =
  "Verify commercial demand from public non-social buyer venues with verbatim quote verification, budget-proof scoring, and deterministic Go/Maybe/Rethink verdicts.";

export const metadata: Metadata = {
  metadataBase: getAppBaseUrl(),
  title: {
    default: SITE_TITLE,
    template: "%s | Proof of Pain",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Proof of Pain",
  openGraph: {
    type: "website",
    siteName: "Proof of Pain",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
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
