import type { MetadataRoute } from "next";

/** To install it on a phone, tablet or computer: it opens in its own window. Browsers only offer it over https or on localhost. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MotorOps",
    short_name: "MotorOps",
    description: "ERP para talleres mecánicos",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f6",
    theme_color: "#f5f5f6",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
