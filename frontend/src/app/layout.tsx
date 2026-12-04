import type { Metadata, Viewport } from "next";
// Fonts are self-hosted from npm (no request to fonts.googleapis.com / fonts.gstatic.com),
// so dev and builds work on networks that block Google Fonts.
import "@fontsource/poppins/300.css";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import { Providers } from "@/components/providers";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Workspace", template: "%s · Workspace" },
  description: "Manage WhatsApp leads, conversations and follow-ups in one place.",
  // Installed on iPhone/iPad from Safari's Share menu (the manifest covers other browsers).
  appleWebApp: { capable: true, title: "Skillboost", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f5f6f1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Light by default; the inline script switches to a saved dark preference
    // before first paint, so suppressHydrationWarning lets React keep it.
    <html lang="en" data-theme="light" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
