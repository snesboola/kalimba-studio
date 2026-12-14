import type { Metadata } from "next";
import { TunerView } from "./TunerView";

export const metadata: Metadata = { title: "Tuner" };

export default function TunerPage() {
  return <TunerView />;
}
