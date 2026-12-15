import Link from "next/link";
import { redirect } from "next/navigation";
import { assignConversationAction, linkConversationCustomerAction, setConversationStatusAction, setHandlingModeAction, takeOverConversationAction } from "@/app/comm-actions";
import { ConversationDirectory, type DirectoryRow } from "@/components/inbox/conversation-directory";
import { actorLabel, DEFAULT_VIEW, deliveryText, handlingLabel, HUMAN_HANDLING_MODES, inboxHref } from "@/components/inbox/format";
import { InboxSync } from "@/components/inbox/inbox-sync";
import { LocalTime } from "@/components/inbox/inbox-time";
import { ChatScroller, DetailsToggle, InboxWorkspace } from "@/components/inbox/inbox-workspace";
import { MessageComposer } from "@/components/inbox/message-composer";
import { RecordSearch } from "@/components/record-search";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant, type Session } from "@/server/access";
import { getSession } from "@/server/auth";
import { connectionLabel, currentEmployeeId, getConversation, listChannels, listInbox } from "@/server/crm/inbox";
import { latestInboxExtraction } from "@/server/crm/inbox-extraction";
import { canExportInbox } from "@/server/crm/inbox-excel";
import { whatsappOrderIntakeEnabled } from "@/server/crm/features";
import { grokOrderIntakeConfig } from "@/server/crm/grok-order-intake";
import { leadChoices } from "@/server/crm/leads";
import { ticketsForCustomer } from "@/server/crm/tickets";
import { tasksForCustomer } from "@/server/crm/work";
import { whatsappManualReplyReady, whatsappReceiveReady } from "@/server/crm/whatsapp";
import { emailReady } from "@/server/crm/email";

type SearchParams = { c?: string; view?: string; q?: string; channel?: string; priority?: string; page?: string; before?: string; error?: string; saved?: string };

type Detail = NonNullable<Awaited<ReturnType<typeof getConversation>>>;
type Choices = Awaited<ReturnType<typeof leadChoices>>;
type Extraction = Awaited<ReturnType<typeof latestInboxExtraction>>;

function Banner({ error, saved }: { error?: string; saved?: string }) {
  if (error) return <p className="chat-banner chat-banner-error" role="alert">{error}</p>;
  if (saved) return <p className="chat-banner" role="status">Saved. Nothing was delivered to an external provider.</p>;
  return null;
}

function ThreadView({ detail, personName, signal, composer, banner, older, back }: {
  detail: Detail;
  personName: (employeeId: string | null) => string;
  signal: string;
  composer: React.ReactNode;
  banner: React.ReactNode;
  older: string | null;
  back: string;
}) {
  const { conversation } = detail;
  const connection = detail.channelKey === "whatsapp" && !whatsappReceiveReady() ? "Stored history" : connectionLabel(detail.connectionState);
  const disconnected = connection !== "Connected" && detail.connectionState !== "local";
  return (
    <div className="chat-pane">
      <header className="chat-head">
        <Link className="inbox-back" href={back}>Conversations</Link>
        <div className="chat-title">
          <h2>{conversation.subject || conversation.businessNumber}</h2>
          <p>
            {conversation.businessNumber} · {detail.customerName || "Unresolved participant"} · {detail.channelName}
            {" · "}<span className={disconnected ? "text-warn" : ""}>{connection}</span>
          </p>
        </div>
        <DetailsToggle />
      </header>
      <ChatScroller signal={signal}>
        {older ? <Link className="chat-older" href={older} scroll={false}>Load older messages</Link> : null}
        {detail.messages.length === 0 ? <p className="chat-none">No messages are recorded.</p> : null}
        {detail.messages.map((message) => {
          const bubble = message.direction === "internal" ? "bubble-internal" : message.direction === "out" ? "bubble-out" : "bubble-in";
          const author = personName(message.actorEmployeeId);
          const sender = message.direction === "in"
            ? (message.senderLabel && message.senderLabel !== "Participant" ? message.senderLabel : detail.customerName || "Participant")
            : author || message.senderLabel || (message.direction === "internal" ? "Internal note" : "Staff");
          const provenance = actorLabel(message.actorKind);
          return (
            <article key={message.id} className="chat-row" data-dir={message.direction} data-draft={message.recordingState === "draft"}>
              <div className={bubble} data-ai={message.actorKind === "ai" || message.actorKind === "ai_assisted"}>
                {message.direction === "internal" ? <span className="bubble-tag">Internal note</span> : null}
                {message.body}
              </div>
              <p className="chat-meta">
                <span>{sender}</span>
                {provenance ? <span className="chat-badge">{provenance}</span> : null}
                <LocalTime iso={message.createdAt.toISOString()} />
              </p>
              <p className="chat-delivery">{deliveryText(message)}{message.provenance && message.actorKind !== "human" && message.actorKind !== "customer" ? ` · ${message.provenance}` : ""}</p>
            </article>
          );
        })}
      </ChatScroller>
      {banner}
      {composer}
    </div>
  );
}

function ContextView({ session, detail, choices, myEmployeeId, assigneeLabel, returnPath, tickets, tasks, extraction }: {
  session: Session;
  detail: Detail;
  choices: Choices;
  myEmployeeId: string | null;
  assigneeLabel: string;
  returnPath: string;
  tickets: { id: string; ticketNumber: string }[];
  tasks: { id: string; title: string }[];
  extraction: Extraction;
}) {
  const { conversation } = detail;
  const canWriteConversation = hasGrant(session, "crm.conversations", "write");
  const canAssign = hasGrant(session, "crm.conversations", "assign");
  const canTenant = hasGrant(session, "crm.conversations", "tenant");
  const canResolve = hasGrant(session, "crm.conversations", "resolve");
  const mine = Boolean(myEmployeeId) && conversation.assignedEmployeeId === myEmployeeId;
  const unassigned = !conversation.assignedEmployeeId;
  const aiMode = conversation.handlingMode === "ai_handling" || conversation.handlingMode === "ai_copilot";
  const statusName = detail.statuses.find((status) => status.key === conversation.status)?.name ?? conversation.status;
  const resolved = detail.statuses.find((status) => status.key === conversation.status)?.kind === "resolved";
  const resolveKey = detail.statuses.find((status) => status.kind === "resolved")?.key;
  const reopenKey = detail.statuses.find((status) => status.key === "open")?.key ?? detail.statuses.find((status) => status.kind === "open")?.key;
  const canClaim = canWriteConversation && Boolean(myEmployeeId) && unassigned && !aiMode;
  const canTakeOver = canWriteConversation && Boolean(myEmployeeId) && !mine && (aiMode || !unassigned) && (unassigned || canAssign || canTenant);
  const canRelease = canWriteConversation && !unassigned && (mine || canAssign || canTenant);
  const canChangeMode = canAssign || canTenant;
  const hidden = (
    <>
      <input type="hidden" name="id" value={conversation.id} />
      <input type="hidden" name="version" value={conversation.assignmentVersion} />
      <input type="hidden" name="return" value={returnPath} />
    </>
  );

  return (
    <div className="ctx">
      <section>
        <h2>Customer</h2>
        {conversation.customerId
          ? <Link className="ctx-name" href={`/crm/customers/${conversation.customerId}`}>{detail.customerName || "Open customer profile"}</Link>
          : <p className="ctx-name ctx-muted">No customer is linked.</p>}
        <dl className="ctx-facts">
          <div><dt>Channel</dt><dd>{detail.channelName} · {detail.channelKey === "whatsapp" && !whatsappReceiveReady() ? "Stored history" : connectionLabel(detail.connectionState)}</dd></div>
          <div><dt>Priority</dt><dd className="capitalize">{conversation.priority}</dd></div>
          <div><dt>Status</dt><dd>{statusName}</dd></div>
          <div><dt>Assignee</dt><dd>{assigneeLabel}</dd></div>
          <div><dt>Handling</dt><dd>{handlingLabel(conversation.handlingMode)}</dd></div>
        </dl>
      </section>

      {detail.channelKey === "whatsapp" ? (
        <section>
          <h2>Order intake</h2>
          {extraction?.adapter === "grok-pending" ? <p className="ctx-muted">Waiting for Grok extraction.</p> : extraction ? (
            <>
              <p>{extraction.adapter.startsWith("grok:") ? `Extracted by ${extraction.adapter.slice(5)}` : "Extracted by local rules"} · Unreviewed</p>
              {extraction.error ? <p className="ctx-muted">{extraction.error}</p> : null}
              {extraction.fields.summary ? <p>{extraction.fields.summary}</p> : null}
              <dl className="ctx-facts">
                {([
                  ["intent", "Intent"], ["department", "Department"], ["customer_kind", "Customer type"],
                  ["product", "Requested product"], ["quantity", "Quantity"], ["delivery_date", "Requested date"],
                  ["city", "Location"], ["budget", "Budget"],
                ] as const).map(([key, label]) => extraction.fields[key] ? (
                  <div key={key}><dt>{label}</dt><dd>{extraction.fields[key]}{key === "budget" && extraction.fields.budget_currency ? ` ${extraction.fields.budget_currency}` : ""}</dd></div>
                ) : null)}
              </dl>
              {extraction.missing.length ? <p className="ctx-muted">Still needed: {extraction.missing.map((field) => field.replaceAll("_", " ")).join(", ")}.</p> : null}
            </>
          ) : <p className="ctx-muted">No extraction is recorded for this conversation.</p>}
          {hasGrant(session, "sales.orders", "read") ? <Link className="ctx-link" href="/sales/orders">Open order requests</Link> : null}
        </section>
      ) : null}

      <section>
        <h2>Ownership</h2>
        <div className="ctx-actions">
          {canClaim ? <form action={assignConversationAction}>{hidden}<input type="hidden" name="employeeId" value={myEmployeeId ?? ""} /><SubmitButton label="Claim" pendingLabel="Claiming" className="inbox-btn inbox-btn-primary" /></form> : null}
          {canTakeOver ? <form action={takeOverConversationAction}>{hidden}<SubmitButton label="Take over" pendingLabel="Taking over" className="inbox-btn inbox-btn-primary" /></form> : null}
          {canRelease ? <form action={assignConversationAction}>{hidden}<input type="hidden" name="employeeId" value="" /><SubmitButton label="Release" pendingLabel="Releasing" className="inbox-btn" /></form> : null}
          {!resolved && resolveKey && canResolve ? <form action={setConversationStatusAction}>{hidden}<input type="hidden" name="status" value={resolveKey} /><SubmitButton label="Resolve" pendingLabel="Resolving" className="inbox-btn" /></form> : null}
          {resolved && reopenKey && canWriteConversation ? <form action={setConversationStatusAction}>{hidden}<input type="hidden" name="status" value={reopenKey} /><SubmitButton label="Reopen" pendingLabel="Reopening" className="inbox-btn inbox-btn-primary" /></form> : null}
        </div>
        {!canClaim && !canTakeOver && !canRelease && !(resolveKey && canResolve) && !(resolved && canWriteConversation) ? <p className="ctx-muted">No ownership actions are available to you here.</p> : null}

        {canAssign && choices.employees.length ? (
          <form action={assignConversationAction} className="ctx-form">
            {hidden}
            <label>Transfer to
              <select name="employeeId" defaultValue="">
                <option value="" disabled>Choose an employee</option>
                {choices.employees.filter((person) => person.id !== conversation.assignedEmployeeId).map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}
              </select>
            </label>
            <SubmitButton label="Transfer" pendingLabel="Transferring" className="inbox-btn" />
          </form>
        ) : null}

        {canChangeMode ? (
          <form action={setHandlingModeAction} className="ctx-form">
            {hidden}
            <label>Handling mode
              <select name="mode" defaultValue={conversation.handlingMode}>
                {aiMode ? <option value={conversation.handlingMode} disabled>{handlingLabel(conversation.handlingMode)} (disabled)</option> : null}
                {HUMAN_HANDLING_MODES.map((mode) => <option key={mode.key} value={mode.key}>{mode.label}</option>)}
              </select>
            </label>
            <SubmitButton label="Apply" pendingLabel="Applying" className="inbox-btn" />
          </form>
        ) : null}

        {canWriteConversation ? (
          <form action={setConversationStatusAction} className="ctx-form">
            {hidden}
            <label>Status
              <select name="status" defaultValue={conversation.status}>{detail.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}</select>
            </label>
            <SubmitButton label="Update" pendingLabel="Updating" className="inbox-btn" />
          </form>
        ) : null}
      </section>

      {canWriteConversation && !conversation.customerId ? (
        <section>
          <h2>Link a customer</h2>
          <form action={linkConversationCustomerAction} className="ctx-form">
            {hidden}
            <RecordSearch kind="customer" name="customerId" label="Customer" />
            <SubmitButton label="Link customer" pendingLabel="Linking" className="inbox-btn" />
          </form>
        </section>
      ) : null}

      <section>
        <h2>Tickets</h2>
        {tickets.length ? <ul>{tickets.map((ticket) => <li key={ticket.id}><Link href={`/crm/tickets/${ticket.id}`}>{ticket.ticketNumber}</Link></li>)}</ul> : <p className="ctx-muted">None linked.</p>}
        {hasGrant(session, "crm.tickets", "write") ? <Link className="ctx-link" href={`/crm/tickets/new?conversation=${conversation.id}&customer=${conversation.customerId ?? ""}`}>Create a ticket</Link> : null}
        {hasGrant(session, "crm.leads", "write") ? <Link className="ctx-link" href={`/crm/leads/new?customer=${conversation.customerId ?? ""}`}>Create a lead</Link> : null}
      </section>

      <section>
        <h2>Tasks</h2>
        {tasks.length ? <ul>{tasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul> : <p className="ctx-muted">None.</p>}
      </section>

      <section>
        <h2>History</h2>
        {detail.events.length ? (
          <ol className="ctx-history">
            {detail.events.slice(0, 12).map((event) => (
              <li key={event.id}>
                <span>{event.reason || event.kind}{event.toValue ? ` → ${event.toValue}` : ""}</span>
                <LocalTime iso={event.createdAt.toISOString()} />
              </li>
            ))}
          </ol>
        ) : <p className="ctx-muted">No changes recorded.</p>}
        <Link className="ctx-link" href={`/crm/inbox/${conversation.id}`}>Open full conversation page</Link>
      </section>
    </div>
  );
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const view = params.view || DEFAULT_VIEW;
  const q = params.q ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const selectedId = params.c || null;
  const before = params.before && !Number.isNaN(Date.parse(params.before)) ? params.before : undefined;

  // Load the open thread first: it records the read marker, so the directory's unread badges are already current.
  const detail = selectedId ? await getConversation(session, selectedId, before) : null;
  const [listed, channels, choices, myEmployeeId] = await Promise.all([
    listInbox(session, { view, q, channel: params.channel, priority: params.priority, page }),
    listChannels(session),
    leadChoices(session),
    currentEmployeeId(session),
  ]);
  if (!listed) redirect("/denied");

  const [tickets, tasks, extraction] = await Promise.all([
    detail?.conversation.customerId ? ticketsForCustomer(session, detail.conversation.customerId) : [],
    detail?.conversation.customerId ? tasksForCustomer(session, detail.conversation.customerId) : [],
    detail?.channelKey === "whatsapp" ? latestInboxExtraction(session, detail.conversation.id) : null,
  ]);
  const receiveReady = whatsappReceiveReady();
  const grok = grokOrderIntakeConfig();

  const filters = { view, q, channel: params.channel, priority: params.priority, page };
  const returnPath = inboxHref({ ...filters, c: detail?.conversation.id });
  const backHref = inboxHref(filters);

  const rows: DirectoryRow[] = listed.rows.map(({ conversation, customerName, channelName, channelKey, connectionState, unread, preview }) => ({
    id: conversation.id,
    title: conversation.subject || conversation.businessNumber,
    customerName: customerName ?? "",
    channelName,
    connectionState: channelKey === "whatsapp" && !receiveReady ? "disconnected" : connectionState,
    connection: channelKey === "whatsapp" && !receiveReady ? "Stored history" : connectionLabel(connectionState),
    status: conversation.status,
    priority: conversation.priority,
    handlingMode: conversation.handlingMode,
    assigned: !conversation.assignedEmployeeId ? "none" : conversation.assignedEmployeeId === myEmployeeId ? "me" : "other",
    unread,
    preview,
    lastActivity: conversation.lastActivityAt.toISOString(),
  }));

  const personName = (employeeId: string | null) => (employeeId ? choices.employees.find((person) => person.id === employeeId)?.displayName ?? "" : "");

  const directory = (
    <ConversationDirectory
      rows={rows}
      selectedId={detail?.conversation.id ?? selectedId}
      view={view}
      q={q}
      channel={params.channel ?? ""}
      priority={params.priority ?? ""}
      channels={channels.map((channel) => ({ id: channel.id, name: channel.name }))}
      total={listed.total}
      page={listed.page}
      pageCount={listed.pageCount}
    />
  );

  let thread: React.ReactNode;
  let context: React.ReactNode = <p className="ctx-placeholder">Customer details, ownership and handling controls appear here once you open a conversation.</p>;

  if (detail) {
    const { conversation } = detail;
    const canWriteMessages = hasGrant(session, "crm.messages", "write");
    const mine = Boolean(myEmployeeId) && conversation.assignedEmployeeId === myEmployeeId;
    const unassigned = !conversation.assignedEmployeeId;
    const aiMode = conversation.handlingMode === "ai_handling" || conversation.handlingMode === "ai_copilot";
    const assigneeLabel = unassigned ? "Unassigned" : mine ? "You" : personName(conversation.assignedEmployeeId) || "Another employee";
    // Live sending exists only for a connected, configured WhatsApp channel. Everything else records locally.
    const live = detail.channelKey === "whatsapp" && detail.connectionState === "connected" && whatsappManualReplyReady();
    const emailLive = detail.channelKey === "email" && detail.connectionState === "connected" && emailReady();
    const local = detail.connectionState === "local";
    const blockedReason = !canWriteMessages
      ? "You do not have permission to write messages."
      : unassigned
        ? aiMode ? "The AI is handling this conversation. Take over to reply." : "Claim this conversation before replying."
        : `Assigned to ${assigneeLabel}. Only the assignee can reply. Take over or ask for a transfer.`;
    const deliveryNote = live
      ? "Sends through WhatsApp. Free-text replies are accepted within 24 hours of the customer's last message."
      : emailLive
        ? "Sends by email to the customer's address."
        : local
        ? "Recorded in PLU only. Nothing is delivered to the customer."
        : `${detail.channelName} delivery is off. Replies are recorded in PLU only and are not delivered.`;
    const canClaim = canWriteMessages && hasGrant(session, "crm.conversations", "write") && Boolean(myEmployeeId) && unassigned && !aiMode;
    const oldest = detail.messages[0]?.createdAt.toISOString();
    const newest = detail.messages[detail.messages.length - 1]?.id ?? "none";

    thread = (
      <ThreadView
        detail={detail}
        personName={personName}
        signal={`${conversation.id}:${newest}`}
        older={oldest && detail.messages.length >= 50 ? inboxHref({ ...filters, c: conversation.id, before: oldest }) : null}
        back={backHref}
        banner={<Banner error={params.error} saved={params.saved} />}
        composer={(
          <MessageComposer
            conversationId={conversation.id}
            version={conversation.assignmentVersion}
            transport={live ? "whatsapp" : emailLive ? "email" : "local"}
            canSend={canWriteMessages && mine}
            canDraft={canWriteMessages && local}
            blockedReason={blockedReason}
            deliveryNote={deliveryNote}
            claimAs={canClaim ? myEmployeeId : null}
            returnPath={returnPath}
          />
        )}
      />
    );
    context = (
      <ContextView
        session={session}
        detail={detail}
        choices={choices}
        myEmployeeId={myEmployeeId}
        assigneeLabel={assigneeLabel}
        returnPath={returnPath}
        tickets={tickets}
        tasks={tasks}
        extraction={extraction}
      />
    );
  } else if (selectedId) {
    thread = (
      <div className="chat-empty">
        <Link className="inbox-back" href={backHref}>Conversations</Link>
        <h2>Conversation unavailable</h2>
        <p>This conversation does not exist, or you do not have access to it.</p>
        <Banner error={params.error} />
      </div>
    );
  } else {
    thread = (
      <div className="chat-empty">
        <h2>Select a conversation</h2>
        <p>Choose a conversation from the list to read the thread, reply, or add an internal note. Connected channels deliver provider messages here. Disconnected channels record communication locally only; delivery is never simulated.</p>
      </div>
    );
  }

  return (
    <main className="inbox-page" data-selected={Boolean(selectedId)}>
      <InboxSync />
      <div className="inbox-top">
        <div className="inbox-top-title">
          <h1>Unified inbox</h1>
          <p>{listed.total} conversations · {receiveReady ? "WhatsApp receiver configured" : "WhatsApp history only"} · {!whatsappOrderIntakeEnabled() ? "Order intake off" : grok.configured ? "Grok extraction configured" : "Local order extraction"}</p>
        </div>
        <div className="inbox-top-links">
          {hasGrant(session, "crm.conversations", "write") ? <Link href="/crm/inbox/new">Record a conversation</Link> : null}
          {hasGrant(session, "crm.channels", "read") ? <Link href="/crm/channels">Channels</Link> : null}
          {/* A file download, not a page: a plain link so the browser saves it. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          {canExportInbox(session) ? <a href="/crm/inbox/export">Export inbox (.xlsx)</a> : null}
          {detail && canExportInbox(session) ? <a href={`/crm/inbox/export?conversation=${detail.conversation.id}`}>Export this chat</a> : null}
        </div>
      </div>
      <InboxWorkspace selectedId={detail?.conversation.id ?? selectedId} directory={directory} thread={thread} context={context} />
    </main>
  );
}
