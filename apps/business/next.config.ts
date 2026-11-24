import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites(){return [{source:"/favicon.ico",destination:"/branding/goods-keeping-icon.png"}];},
};

export default nextConfig;
