import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: "/aquaforceforservicepartner",
  devIndicators: false,
  async redirects() {
    return [
      {
        source: "/",
        destination: "/aquaforceforservicepartner",
        basePath: false,
        permanent: false,
      },
      {
        source: "/aquaforceforgigworkers",
        destination: "/aquaforceforservicepartner",
        basePath: false,
        permanent: true,
      },
      {
        source: "/aquaforceforgigworkers/:path*",
        destination: "/aquaforceforservicepartner/:path*",
        basePath: false,
        permanent: true,
      },
    ];
  },
  async headers() {
    const immutableCache = [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ];
    return [
      { source: "/images/:path*", headers: immutableCache },
      { source: "/customer-videos/:path*", headers: immutableCache },
      { source: "/:file*.mp4", headers: immutableCache },
      { source: "/:file*.webp", headers: immutableCache },
      { source: "/:file*.svg", headers: immutableCache },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    dangerouslyAllowSVG: true,
    minimumCacheTTL: 31536000,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default nextConfig;
