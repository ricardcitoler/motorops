"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { toast } from "sonner";
import { ArrowUp, LayoutDashboard, Maximize2, MessagesSquare, Minimize2, Plug, Sparkles, Square, SquarePen, Users, X } from "lucide-react";
import { CHAT_MAX_LENGTH, type DashboardSummaryDto, type ShownChartDto } from "@motorops/shared";
import { ChangeCard } from "@/components/assistant-change";
import { ChatList } from "@/components/assistant-chats";
import { MetricChart } from "@/components/metric-chart";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { apiGet } from "@/lib/api.client";
import { serialize } from "@/lib/search-params";
import { newChat, openChat, textOf, updateOpen, useOpenChat } from "@/lib/assistant-chat";
import { cn } from "@/lib/utils";
import { useMetricLabels } from "@/lib/metric-labels";
import { renderMarkdown } from "@/lib/markdown";

type Part = UIMessage["parts"][number];

/** The chart drawn by a tool, if the part is one. */
const chartOf = (part: Part): ShownChartDto | null => {
  if (part.type !== "tool-query_data" || !("state" in part) || part.state !== "output-available") return null;
  const output = part.output as ShownChartDto | null;
  return output?.chart ? output : null;
};

/** The new record or edit it proposed, for the person to confirm. */
const changeOf = (part: Part): string | null =>
  part.type === "tool-propose_change" && "state" in part && part.state === "output-available" ? ((part.output as { proposalId?: string } | null)?.proposalId ?? null) : null;

export interface AssistantProps {
  /** User and workshop of the conversation. */
  owner: string;
  /** The workshop has an AI connected. */
  enabled: boolean;
  /** Whoever asks can connect it. */
  configure: boolean;
  analytics: boolean;
}

const PAGE = "/asistente";
/** The full page asks to go back to the floating chat, which lives in the application's frame. */
const FLOAT_EVENT = "assistant:float";

const TOGGLE_EVENT = "assistant:toggle";
// On the chat page one is already in it, and on the signature screen the customer is holding the tablet.
const hiddenOn = (pathname: string) => pathname === PAGE || /\/firmar(\/|$)/.test(pathname);

/**
 * The button that opens the chat, in the sidebar (on a phone, in the header and as an icon only). It does not float over the page:
 * it covered amounts and buttons.
 */
export function AssistantTrigger({ compact }: { compact?: boolean }) {
  const t = useTranslations("assistant");
  if (hiddenOn(usePathname())) return null;
  return (
    <Button
      variant="outline"
      size={compact ? "icon" : "default"}
      aria-label={compact ? t("open") : undefined}
      onClick={() => window.dispatchEvent(new Event(TOGGLE_EVENT))}
      className={compact ? "text-primary" : "w-full shrink-0 justify-start gap-2.5 px-3 text-primary"}
    >
      <Sparkles strokeWidth={1.5} aria-hidden />
      {!compact && t("open")}
    </Button>
  );
}

/** The chat window, over any screen. `AssistantTrigger` opens it. */
export function AssistantDock(props: AssistantProps) {
  const t = useTranslations("assistant");
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [listing, setListing] = useState(false);
  /** What had the focus on opening: it returns there on closing. */
  const opener = useRef<Element>(null);
  const lastPage = useRef("/");

  useEffect(() => {
    if (pathname !== PAGE) lastPage.current = pathname + window.location.search;
  }, [pathname]);

  useEffect(() => {
    const float = () => {
      setOpen(true);
      router.push(lastPage.current);
    };
    const toggle = () => {
      opener.current = document.activeElement;
      setOpen((o) => !o);
    };
    window.addEventListener(FLOAT_EVENT, float);
    window.addEventListener(TOGGLE_EVENT, toggle);
    return () => {
      window.removeEventListener(FLOAT_EVENT, float);
      window.removeEventListener(TOGGLE_EVENT, toggle);
    };
  }, [router]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => opener.current instanceof HTMLElement && opener.current.focus());
  }

  if (!open || hiddenOn(pathname)) return null;
  return (
    <section
      role="dialog"
      aria-label={t("title")}
      onKeyDown={(e) => {
        // Escape first closes whatever is open on top: a row menu or a side panel, which lives in <body>.
        const inside = e.currentTarget.contains(e.target as Node) && !e.currentTarget.querySelector(":popover-open");
        if (e.key === "Escape" && inside) close();
      }}
      className="fixed inset-0 z-40 flex flex-col bg-card text-card-foreground shadow-xl ring-1 ring-border sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[min(42rem,calc(100dvh-2rem))] sm:w-[27rem] sm:rounded-xl print:hidden"
    >
      <Header {...props} as="h2" listing={listing} onList={setListing}>
        <Link href={PAGE} aria-label={t("expand")} title={t("expand")} className={buttonVariants({ variant: "ghost", size: "icon" })}>
          <Maximize2 strokeWidth={1.5} aria-hidden />
        </Link>
        <Button variant="ghost" size="icon" aria-label={t("close")} title={t("close")} onClick={close}>
          <X strokeWidth={1.5} aria-hidden />
        </Button>
      </Header>
      {/* On a phone the chat covers the screen: following a link closes it to see it. */}
      {listing ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ChatList owner={props.owner} onPick={() => setListing(false)} />
        </div>
      ) : (
        <Conversation {...props} onNavigate={() => window.matchMedia("(max-width: 639px)").matches && setOpen(false)} />
      )}
    </section>
  );
}

/** The same chat at full page, with the list of conversations beside it. */
export function AssistantPage({ chatId, ...props }: AssistantProps & { chatId: string | null }) {
  const t = useTranslations("assistant");
  const open = useOpenChat(props.owner);
  const [listing, setListing] = useState(false);

  // The one the URL asks for (on reload, or the link a colleague shared).
  useEffect(() => {
    if (chatId) void openChat(chatId).then((found) => found || toast.error(t("chatGone")));
  }, [chatId, t]);
  const saved = open.title !== null;
  useEffect(() => {
    if (saved) window.history.replaceState(null, "", serialize.assistant(PAGE, { chat: open.id }));
  }, [saved, open.id]);

  return (
    <section className="flex h-[calc(100dvh-7rem)] min-h-96 flex-col overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-border md:h-[calc(100dvh-4rem)]">
      <Header {...props} as="h1" listing={listing} onList={setListing} wide>
        <Button variant="ghost" size="icon" aria-label={t("float")} title={t("float")} onClick={() => window.dispatchEvent(new Event(FLOAT_EVENT))}>
          <Minimize2 strokeWidth={1.5} aria-hidden />
        </Button>
      </Header>
      <div className="flex min-h-0 flex-1">
        {props.enabled && (
          <nav aria-label={t("chats")} className={cn("overflow-y-auto border-r md:block md:w-80 md:shrink-0", listing ? "w-full" : "hidden")}>
            <ChatList owner={props.owner} onPick={() => setListing(false)} />
          </nav>
        )}
        <div className={cn("min-w-0 flex-1 flex-col md:flex", listing ? "hidden" : "flex")}>
          <Conversation {...props} wide />
        </div>
      </div>
    </section>
  );
}

function Header({
  owner,
  enabled,
  as: Tag,
  listing,
  onList,
  wide = false,
  children,
}: AssistantProps & { as: "h1" | "h2"; listing: boolean; onList: (listing: boolean) => void; wide?: boolean; children: React.ReactNode }) {
  const t = useTranslations("assistant");
  const { title } = useOpenChat(owner);
  return (
    <div className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
      <div className="grid min-w-0 flex-1">
        <Tag className="flex items-center gap-2 text-base font-medium">
          <Sparkles className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          {t("title")}
        </Tag>
        {title && !listing && <p className={cn("truncate text-xs text-muted-foreground", wide && "md:hidden")}>{title}</p>}
      </div>
      {enabled && (
        <>
          {/* At full page and with room, the list is always in view. */}
          <Button variant={listing ? "secondary" : "ghost"} aria-pressed={listing} className={wide ? "md:hidden" : undefined} onClick={() => onList(!listing)}>
            <MessagesSquare strokeWidth={1.5} aria-hidden />
            {t("chats")}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              newChat();
              if (wide) window.history.replaceState(null, "", PAGE);
              onList(false);
            }}
          >
            <SquarePen strokeWidth={1.5} aria-hidden />
            {t("newChat")}
          </Button>
        </>
      )}
      {children}
    </div>
  );
}

function Conversation({ owner, enabled, configure, analytics, wide = false, onNavigate }: AssistantProps & { wide?: boolean; onNavigate?: () => void }) {
  const t = useTranslations("assistant");
  const router = useRouter();
  const [text, setText] = useState("");
  const open = useOpenChat(owner);
  const { messages, sendMessage, status, stop, error, clearError } = useChat({ chat: open.chat });
  const log = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const column = wide ? "mx-auto w-full max-w-3xl" : "";

  // Only the conversation scrolls, not the screen behind it.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, status, error]);

  function send(question: string) {
    const value = question.trim();
    if (!value || busy) return;
    clearError();
    setText("");
    if (!open.title) updateOpen(open.id, { title: value });
    void sendMessage({ text: value });
  }

  if (!enabled) {
    return (
      <div className={cn("grid content-start justify-items-start gap-4 p-4", column)}>
        <p className="text-sm">{t(configure ? "offConfigure" : "off")}</p>
        {configure && (
          <Link href="/conexiones" onClick={onNavigate} className={buttonVariants()}>
            <Plug strokeWidth={1.5} aria-hidden />
            {t("connect")}
          </Link>
        )}
      </div>
    );
  }

  const examples = analytics ? (["exampleSales", "exampleOrders", "exampleHelp"] as const) : (["exampleOrders", "exampleHelp"] as const);

  return (
    <>
      <div
        ref={log}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        // Links in an answer go to a screen of the application: navigation happens without reloading and the conversation stays.
        onClick={(e) => {
          const link = (e.target as HTMLElement).closest("a");
          if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          onNavigate?.();
          router.push(link.getAttribute("href")!);
        }}
      >
        <div role="log" aria-live="polite" aria-busy={busy} aria-label={t("title")} className={cn("grid grid-cols-[minmax(0,1fr)] content-start gap-5", column)}>
          {messages.length === 0 && open.mine && !open.hidden && (
            <div className="grid justify-items-start gap-2">
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
              {examples.map((key) => (
                <Button key={key} variant="outline" className="h-auto py-2 text-left whitespace-normal" onClick={() => send(t(key))}>
                  {t(key)}
                </Button>
              ))}
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} message={m} done={m !== last || !busy} />
          ))}
          {open.hidden && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{t("hidden")}</p>}
          {busy && !(last?.role === "assistant" && last.parts.at(-1)?.type === "text") && <p className="animate-pulse text-sm text-muted-foreground motion-reduce:animate-none">{t("thinking")}</p>}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {messageOf(error) ?? t("failed")}
            </p>
          )}
        </div>
      </div>
      {!open.mine ? (
        <p className="flex items-center gap-2 border-t p-4 text-sm text-muted-foreground">
          <Users className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
          {t("readOnly", { name: open.ownerName })}
        </p>
      ) : (
        <form
          className="border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <div className={cn("grid gap-2", column)}>
            <div className="flex items-end gap-2">
              <Textarea
                autoFocus
                rows={1}
                value={text}
                maxLength={CHAT_MAX_LENGTH}
                aria-label={t("question")}
                placeholder={t("question")}
                className="max-h-40 min-h-10 flex-1 resize-none"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  send(text);
                }}
              />
              {busy ? (
                <Button type="button" variant="outline" size="icon" className="size-10" aria-label={t("stop")} onClick={() => void stop()}>
                  <Square strokeWidth={1.5} aria-hidden />
                </Button>
              ) : (
                <Button type="submit" size="icon" className="size-10" aria-label={t("send")} disabled={!text.trim()}>
                  <ArrowUp strokeWidth={1.5} aria-hidden />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t(open.shared ? "noticeShared" : "notice")}</p>
          </div>
        </form>
      )}
    </>
  );
}

/** Before the answer starts, the error is the API's JSON response; afterwards, only its text. */
function messageOf(error: Error) {
  try {
    const { message } = JSON.parse(error.message) as { message?: unknown };
    return typeof message === "string" ? message : null;
  } catch {
    // A network failure is a browser TypeError, in English.
    return error instanceof TypeError ? null : error.message || null;
  }
}

function Message({ message, done }: { message: UIMessage; done: boolean }) {
  const t = useTranslations("assistant");
  if (message.role === "user") {
    return <p className="max-w-[85%] justify-self-end rounded-lg bg-muted px-3 py-2 text-sm break-words whitespace-pre-wrap">{textOf(message)}</p>;
  }
  const shown = message.parts.some((p) => (p.type === "text" && p.text.trim()) || chartOf(p) || changeOf(p));
  return (
    <div className="grid min-w-0 gap-3 text-sm break-words">
      {message.parts.map((p, i) => {
        if (p.type === "text") return <div key={i} className="grid gap-3">{renderMarkdown(p.text, { untrusted: true })}</div>;
        const chart = chartOf(p);
        const change = changeOf(p);
        if (change) return <ChangeCard key={i} id={change} />;
        return chart && <Chart key={i} {...chart} />;
      })}
      {done && !shown && <p className="text-muted-foreground">{t("noAnswer")}</p>}
    </div>
  );
}

function Chart({ title, chart, query, result }: ShownChartDto) {
  const names = useMetricLabels();
  return (
    <figure className="grid gap-3 rounded-lg p-4 ring-1 ring-border">
      <figcaption className="font-medium">{title ?? names.title(query)}</figcaption>
      <MetricChart chart={chart} query={query} result={result} />
      <SaveChart widget={{ kind: "chart", title, chart, query, span: chart === "stat" ? 2 : 3 }} />
    </figure>
  );
}

/** Saves the chart in a dashboard of one's own; if there is none, creates the first one. */
function SaveChart({ widget }: { widget: object }) {
  const t = useTranslations("assistant");
  const { run, pending } = useApiAction();
  const [panels, setPanels] = useState<DashboardSummaryDto[] | null>(null);
  const [panel, setPanel] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  async function save(id: string) {
    let target = id;
    if (!target) {
      const made = await run("POST", "/dashboards", { name: t("newPanelName"), from: "empty" }, { refresh: false });
      if (!made.ok) return;
      target = made.data!.id!;
    }
    const res = await run("POST", `/dashboards/${target}/widgets`, widget, { success: t("saved") });
    if (res.ok) setSaved(target);
  }

  if (saved) {
    return (
      <a href={`/analitica?panel=${saved}`} className="justify-self-start underline underline-offset-4">
        {t("seePanel")}
      </a>
    );
  }
  if (!panels) {
    return (
      <Button
        variant="outline"
        className="justify-self-start"
        disabled={pending}
        onClick={async () => {
          const mine = ((await apiGet<DashboardSummaryDto[]>("/dashboards")) ?? []).filter((d) => d.mine);
          if (!mine.length) return save("");
          setPanel(mine[0].id);
          setPanels(mine);
        }}
      >
        <LayoutDashboard strokeWidth={1.5} aria-hidden />
        {t("save")}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <NativeSelect aria-label={t("panel")} value={panel} onChange={(e) => setPanel(e.target.value)}>
        {panels.map((d) => (
          <NativeSelectOption key={d.id} value={d.id}>
            {d.name}
          </NativeSelectOption>
        ))}
        <NativeSelectOption value="">{t("newPanel")}</NativeSelectOption>
      </NativeSelect>
      <Button disabled={pending} onClick={() => save(panel)}>
        {t("saveHere")}
      </Button>
    </div>
  );
}
