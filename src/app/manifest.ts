import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kalimba Studio",
    short_name: "Kalimba",
    description: "Learn the kalimba with falling notes that listen to your real instrument.",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#17120e",
    theme_color: "#17120e",
    categories: ["music", "education"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
