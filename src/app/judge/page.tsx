import type { Metadata } from "next";
import { JudgeReplayView } from "@/components/JudgeReplayView";
import { getStoreSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Judge Replay · FOGLINE",
  description:
    "Read-only interactive replay of Fogline margin math, fallback selection, and SNS alert deduplication without triggering mutations.",
};

export default async function JudgePage() {
  const initialSnapshot = await getStoreSnapshot();
  return <JudgeReplayView initialSnapshot={initialSnapshot} />;
}
