import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Brick Log",
    short_name: "Brick Log",
    description: "Track your LEGO collection from your phone.",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#f6f1e8",
    theme_color: "#c8102e",
    icons: [
      { src: "./icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "./icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
