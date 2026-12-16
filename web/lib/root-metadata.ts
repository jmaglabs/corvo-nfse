import type { Metadata, Viewport } from "next";

/** Metadata shared by every root layout. A private instance: nothing here is meant for search engines. */
export const rootMetadata: Metadata = {
  title: {
    default: "Corvo",
    template: "%s | Corvo",
  },
  description: "Emissor de notas fiscais open-source (NFS-e, NF-e e NFC-e).",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    other: [{ url: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  },
  robots: { index: false, follow: false },
};

export const rootViewport: Viewport = {
  themeColor: "#0a0a0a",
};
