import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The custom server rewrites asset URLs for subpath hosting, so responses stay uncompressed here.
  compress: false,
};

export default nextConfig;
