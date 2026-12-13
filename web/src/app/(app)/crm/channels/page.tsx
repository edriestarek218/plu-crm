import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { connectionLabel, listChannels } from "@/server/crm/inbox";
import { whatsappOrderIntakeEnabled } from "@/server/crm/features";
import { grokOrderIntakeConfig } from "@/server/crm/grok-order-intake";
import { whatsappManualReplyReady, whatsappReceiveReady } from "@/server/crm/whatsapp";

export default async function ChannelsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.channels", "read")) redirect("/denied");
  const channels = await listChannels(session);
  const receive = whatsappReceiveReady();
  const replies = whatsappManualReplyReady();
  const grok = grokOrderIntakeConfig();
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer service</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Channels</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">The Unified Inbox keeps the history of each channel. Only WhatsApp has an inbound provider integration today. Additional channels are placeholders, not live connections.</p>
      <ul className="mt-6 grid gap-3">
        {channels.map((channel) => (
          <li key={channel.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
            <p className="font-medium">{channel.name}</p>
            {channel.key === "whatsapp" ? <>
              <p className="mt-1 text-sm text-ink/70">{receive ? (channel.connectionState === "connected" ? "Receiver configured · previously received a webhook" : "Receiver configured · awaiting first webhook") : "Live receiver not configured · stored history available"}</p>
              <p className="mt-1 text-sm text-ink/70">{replies ? "Manual WhatsApp replies configured" : "WhatsApp delivery off"} · {!whatsappOrderIntakeEnabled() ? "Order intake off" : grok.configured ? `Grok ${grok.model} configured` : "Rules-only extraction"}</p>
            </> : <p className="mt-1 text-sm text-ink/70">{channel.channelType} · {channel.enabled ? "Enabled" : "Disabled"} · {connectionLabel(channel.connectionState)}</p>}
          </li>
        ))}
      </ul>
    </main>
  );
}
