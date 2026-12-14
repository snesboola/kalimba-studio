import type { NextConfig } from "next";

// GitHub Pages serves plain files from a sub-path (/<repo>). The Pages
// workflow sets PAGES_BASE_PATH, which turns on a static export there.
// Next.js can't yet export with Cache Components, so the export build turns
// them off. Every page is a client-rendered shell, so nothing is lost.
// trailingSlash writes each page as <page>/index.html, because the export
// also makes a <page>/ folder of data files that would clash with
// <page>.html on a static host. Local dev and `next start` are unchanged.
const pagesBasePath = process.env.PAGES_BASE_PATH;
const staticExport = pagesBasePath !== undefined;
const basePath = staticExport ? pagesBasePath : "";

const nextConfig: NextConfig = {
  cacheComponents: !staticExport,
  partialPrefetching: !staticExport,
  ...(staticExport ? { output: "export" as const, basePath, trailingSlash: true, images: { unoptimized: true } } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
