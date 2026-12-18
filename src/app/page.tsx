import { CommandBoard } from "@/components/CommandBoard";
import { getStoreSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialSnapshot = await getStoreSnapshot();
  return <CommandBoard initialSnapshot={initialSnapshot} />;
}
