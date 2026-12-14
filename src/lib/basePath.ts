/**
 * The path the app is served under. Empty when it runs at the root of a
 * domain (npm run dev, next start); "/kalimba-studio" on GitHub Pages.
 * Next.js adds it to <Link> and router paths by itself; files fetched by
 * hand (the audio worklet, the service worker, manifest icons) need it too.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function withBase(path: string): string {
  return `${BASE_PATH}${path}`;
}
