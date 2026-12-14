import type { Configuration } from "webpack";
import nextPWA from "next-pwa";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const withPWA = nextPWA({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  runtimeCaching: [
    {
      urlPattern: new RegExp(`^https://ezaki-lab\\.cloud${basePath ? basePath : ""}/.*`),
      handler: "NetworkFirst",
    },
  ],

});

const nextConfig = {
  reactStrictMode: true,
  assetPrefix: basePath,
  publicRuntimeConfig: {
    basePath,
  },
  productionBrowserSourceMaps: false,

  webpack(config: Configuration) {
    if (config.module?.rules && Array.isArray(config.module.rules)) {
      config.module.rules.push({
        test: /\.svg$/,
        use: ["@svgr/webpack"],
      });
    } else {
      config.module = {
        ...config.module,
        rules: [
          {
            test: /\.svg$/,
            use: ["@svgr/webpack"],
          },
        ],
      };
    }
    return config;
  },

  images: {
    disableStaticImages: true,
    unoptimized: true,
  },
};

export default withPWA(nextConfig);