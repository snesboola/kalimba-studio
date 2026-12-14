import type { Metadata, Viewport } from "next";
import { AppNav } from "@/components/AppNav";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kalimba Studio", template: "%s · Kalimba Studio" },
  description: "Learn the kalimba with falling notes that listen to your real instrument.",
  applicationName: "Kalimba Studio",
  appleWebApp: { capable: true, title: "Kalimba", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#17120e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <AppNav />
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-24 pt-4 sm:pb-8">{children}</main>
        <ServiceWorker />
      </body>
    </html>
  );
}
