import { Suspense } from "react";
import type { Metadata } from "next";
import { PracticeView } from "./PracticeView";

export const metadata: Metadata = { title: "Practice" };

export default function PracticePage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <PracticeView />
    </Suspense>
  );
}
