import { CommandBoard } from "@/components/CommandBoard";
import { getStoreSnapshot } from "@/lib/store";
import { mintUiActionToken } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialSnapshot = await getStoreSnapshot();
  const uiToken = mintUiActionToken(process.env.WEBHOOK_SECRET);
  return <CommandBoard initialSnapshot={initialSnapshot} uiToken={uiToken} />;
}
