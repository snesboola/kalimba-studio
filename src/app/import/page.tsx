import { Suspense } from "react";
import type { Metadata } from "next";
import { ImportView } from "./ImportView";

export const metadata: Metadata = { title: "Import" };

export default function ImportPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <ImportView />
    </Suspense>
  );
}
