import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { connectionLabel, listChannels } from "@/server/crm/inbox";

export default async function ChannelsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "crm.channels", "read")) redirect("/denied");
  const channels = await listChannels(session);
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer service</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Channels</h1>
      <p className="mt-3 text-sm leading-6 text-ink/75">WhatsApp connects through the Meta Cloud API using credentials in the server environment. It shows as connected once the first webhook from WhatsApp arrives. Instagram, Messenger, email, and SMS are listed so the registry exists. They are disconnected.</p>
      <ul className="mt-6 grid gap-3">
        {channels.map((channel) => (
          <li key={channel.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
            <p className="font-medium">{channel.name}</p>
            <p className="mt-1 text-sm text-ink/70">{channel.channelType} · {channel.enabled ? "Enabled" : "Disabled"} · {connectionLabel(channel.connectionState)}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
