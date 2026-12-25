"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useChat } from "@ai-sdk/react";
import { toast } from "sonner";
import { Users } from "lucide-react";
import type { ChatListDto, ChatSummaryDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { RowMenu } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { INTL_LOCALE } from "@/i18n/config";
import { apiGet } from "@/lib/api.client";
import { newChat, openChat, sameAs, updateOpen, useOpenChat } from "@/lib/assistant-chat";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 30;

/** One's own conversations and those others have shared. */
export function ChatList({ owner, onPick }: { owner: string; onPick?: () => void }) {
  const t = useTranslations("assistant");
  const open = useOpenChat(owner);
  const { status } = useChat({ chat: open.chat });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [list, setList] = useState<ChatListDto | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      apiGet<ChatListDto>(`/assistant/chats?limit=${limit}`).then((found) => {
        setFailed(!found);
        if (found) setList(found);
      }),
    [limit],
  );

  // On opening, and when a question is sent or its answer arrives: the order changes and there may be a new one.
  useEffect(() => {
    void load();
  }, [load, status]);

  // The title or status may have changed from the row menu.
  useEffect(() => {
    const mine = list?.items.find((c) => c.id === open.id);
    if (mine && !sameAs(open, mine)) updateOpen(mine.id, { title: mine.title, shared: mine.shared });
  }, [list, open]);

  async function pick(id: string) {
    if (id === open.id || (await openChat(id))) onPick?.();
    else toast.error(t("chatGone"));
  }

  if (!list) return <p className="p-4 text-sm text-muted-foreground">{t(failed ? "chatsFailed" : "chatsLoading")}</p>;
  const groups = [
    { title: t("mine"), items: list.items.filter((c) => c.mine) },
    { title: t("sharedWithYou"), items: list.items.filter((c) => !c.mine) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="grid content-start gap-5 p-3">
      {groups.length === 0 && <p className="px-1 text-sm text-muted-foreground">{t("noChats")}</p>}
      {groups.map((g) => (
        <section key={g.title} className="grid gap-1">
          <h3 className="px-2 text-sm font-medium text-muted-foreground">{g.title}</h3>
          <ul className="grid gap-0.5">
            {g.items.map((c) => (
              <Row key={c.id} chat={c} current={c.id === open.id} onPick={() => void pick(c.id)} onChange={load} />
            ))}
          </ul>
        </section>
      ))}
      {list.more && (
        <Button variant="outline" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          {t("moreChats")}
        </Button>
      )}
    </div>
  );
}

function Row({ chat: c, current, onPick, onChange }: { chat: ChatSummaryDto; current: boolean; onPick: () => void; onChange: () => void }) {
  const t = useTranslations("assistant");
  const locale = useLocale();
  const path = `/assistant/chats/${c.id}`;
  const date = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "short" }).format(new Date(c.lastMessageAt));
  return (
    <li className={cn("flex items-center rounded-lg hover:bg-muted", current && "bg-muted")}>
      <button type="button" aria-current={current || undefined} onClick={onPick} className="grid min-w-0 flex-1 gap-0.5 rounded-lg px-2 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className={cn("truncate text-sm", current && "font-medium")}>{c.title}</span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {c.mine ? date : `${c.ownerName} · ${date}`}
          {c.mine && c.shared && (
            <>
              {" · "}
              <Users className="size-3.5" strokeWidth={1.5} aria-hidden />
              {t("sharedBadge")}
            </>
          )}
        </span>
      </button>
      {c.mine && (
        <RowMenu label={c.title}>
          <CreateForm
            method="PATCH"
            endpoint={path}
            schema="updateChat"
            title={t("rename")}
            openLabel={t("rename")}
            openVariant="outline"
            successText={t("renamed")}
            fields={[{ name: "title", label: t("chatTitle"), required: true, defaultValue: c.title }]}
            onSaved={onChange}
          />
          {c.shared ? (
            <ActionButton method="PATCH" path={path} body={{ shared: false }} label={t("unshare")} icon="lock" successText={t("unshared")} onDone={onChange} />
          ) : (
            <ActionButton method="PATCH" path={path} body={{ shared: true }} label={t("share")} icon="share" confirmText={t("shareConfirm")} successText={t("sharedDone")} onDone={onChange} />
          )}
          <ActionButton
            method="DELETE"
            path={path}
            label={t("deleteChat")}
            danger
            confirmText={t("deleteConfirm", { title: c.title })}
            successText={t("deleted")}
            onDone={() => {
              if (current) newChat();
              onChange();
            }}
          />
        </RowMenu>
      )}
    </li>
  );
}
