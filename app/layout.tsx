import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./workflow-improvements.css";
import "./theme.css";
import { themeBootstrapScript } from "../lib/theme";

export const metadata: Metadata = {
  title: "Renovatie · VvE workspace",
  description: "Record a VvE building assessment and use its evidence to prepare a renovation feasibility study.",
  other: { google: "notranslate" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" translate="no" className="notranslate" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} /></head>
      <body>{children}</body>
    </html>
  );
}

