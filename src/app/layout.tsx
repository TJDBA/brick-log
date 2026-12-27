import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

export const metadata: Metadata = {
  title: "Brick Log",
  description: "Track your LEGO collection from your phone.",
  applicationName: "Brick Log",
  appleWebApp: {
    capable: true,
    title: "Brick Log",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "./icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "./icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "./icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#c8102e",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <meta property="og:title" content="Brick Log" />
        <meta property="og:image" content="./og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body className={`${outfit.variable} ${fraunces.variable}`}>{children}</body>
    </html>
  );
}
