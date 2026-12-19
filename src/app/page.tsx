import { CommandBoard } from "@/components/CommandBoard";
import { getStoreSnapshot } from "@/lib/store";
import { mintUiActionToken } from "@/lib/webhook-auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialSnapshot = await getStoreSnapshot();
  const uiSecret = process.env.UI_ACTION_SECRET || process.env.WEBHOOK_SECRET;
  const uiToken = mintUiActionToken(uiSecret);
  return <CommandBoard initialSnapshot={initialSnapshot} uiToken={uiToken} />;
}
