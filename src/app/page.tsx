import Link from "next/link";
import { HomeDashboard } from "@/components/HomeDashboard";

export default function Home() {
  return (
    <div className="space-y-6">
      <section className="space-y-2 pt-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Learn the kalimba, one tine at a time.</h1>
        <p className="max-w-xl text-muted">Notes fall onto the tines, the app listens to your real kalimba, and in guided mode it waits until you get each note right.</p>
      </section>
      <HomeDashboard />
      <section className="grid gap-3 sm:grid-cols-3">
        <Link href="/library" className="card hover:border-accent">
          <h2 className="font-semibold">♫ Songs</h2>
          <p className="text-sm text-muted">Starter songs and the ones you add.</p>
        </Link>
        <Link href="/import" className="card hover:border-accent">
          <h2 className="font-semibold">+ Add a song</h2>
          <p className="text-sm text-muted">Type in a kalimba tab and play it straight away.</p>
        </Link>
        <Link href="/tuner" className="card hover:border-accent">
          <h2 className="font-semibold">◎ Tuner</h2>
          <p className="text-sm text-muted">Check each tine and get tuning-hammer tips.</p>
        </Link>
      </section>
    </div>
  );
}
