import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./workflow-improvements.css";
import "./information-design.css";

export const metadata: Metadata = {
  title: "Renovatie · VvE workspace",
  description: "Record a VvE building assessment and use its evidence to prepare a renovation feasibility study.",
  other: { google: "notranslate" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" translate="no" className="notranslate">
      <body>{children}</body>
    </html>
  );
}

