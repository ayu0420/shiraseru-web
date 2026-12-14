declare module "next-pwa" {
  import type { NextConfig } from "next";

  type NextPWAOptions = {
    dest?: string;
    register?: boolean;
    skipWaiting?: boolean;
    disable?: boolean;
    runtimeCaching?: unknown[];
    importScripts?: string[];
  };

  function nextPWA(options: NextPWAOptions): (config: NextConfig) => NextConfig;

  export default nextPWA;
}