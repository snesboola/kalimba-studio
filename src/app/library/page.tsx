import type { Metadata } from "next";
import Link from "next/link";
import { SongList } from "@/components/SongList";

export const metadata: Metadata = { title: "Songs" };

export default function LibraryPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Your songs</h1>
        <Link href="/import" className="btn">
          + Add a song
        </Link>
      </div>
      <SongList />
    </div>
  );
}
