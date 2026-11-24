import type { MetadataRoute } from "next";
import { PALETTE } from "../../../shared/tokens/palette";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MIND TRACE AI",
    short_name: "Mind Trace",
    description: "Nền tảng Chăm sóc Sức khỏe Tâm trí Thông minh",
    start_url: "/",
    display: "standalone",
    background_color: PALETTE.canvas,
    theme_color: PALETTE["sage-600"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
