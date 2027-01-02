import type { MetadataRoute } from "next";

/** Lets customers add the site to their home screen like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TeeverHub",
    short_name: "TeeverHub",
    description: "Ойрхон сул ачааны машин",
    lang: "mn",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d4fc4",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
