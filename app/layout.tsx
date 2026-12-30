import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "./globals.css";
import "./workflow-improvements.css";
import "./theme.css";
import "./onboarding.css";
import "./project-workspace.css";
import { themeBootstrapScript } from "../lib/theme";

export const metadata: Metadata = {
  title: "Renovation Compass",
  description: "Guiding homeowners’ associations through renovation",
  other: { google: "notranslate" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" translate="no" className="notranslate" suppressHydrationWarning>
      <body>
        <Script id="theme-bootstrap" strategy="beforeInteractive">
          {themeBootstrapScript}
        </Script>
        {children}
      </body>
    </html>
  );
}

