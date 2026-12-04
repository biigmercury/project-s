import type { MetadataRoute } from "next";

/** Web app manifest: lets browsers install the dashboard as an app (see InstallAppCard). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Skillboost Platform",
    short_name: "Skillboost",
    description: "Manage WhatsApp leads, conversations and follow-ups in one place.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f5f6f1",
    theme_color: "#f5f6f1",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
