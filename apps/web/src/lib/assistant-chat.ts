import { useSyncExternalStore } from "react";
import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import type { ChatDto, ChatSummaryDto } from "@motorops/shared";
import { apiGet } from "@/lib/api.client";

/** The conversation on screen: the same one in the floating chat and at full page. */
export interface OpenChat {
  id: string;
  chat: Chat<UIMessage>;
  /** null while nothing has been asked: it does not exist on the server yet. */
  title: string | null;
  mine: boolean;
  shared: boolean;
  ownerName: string;
  /** It has messages this person cannot see. */
  hidden: boolean;
}

export const textOf = (m: UIMessage) => m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").trim();

// Only the question travels: the API has what came before.
const transport = new DefaultChatTransport({
  api: "/api/v1/assistant/chat",
  prepareSendMessagesRequest: ({ id, messages }) => ({ body: { chatId: id, text: textOf(messages.at(-1)!) } }),
});

const blank = (id: string): OpenChat => ({ id, chat: new Chat<UIMessage>({ id, transport }), title: null, mine: true, shared: false, ownerName: "", hidden: false });

/** On the server there is never a conversation: everyone would share it. */
const SERVER = blank("server");
let owner: string | null = null;
let current = SERVER;
/** Those opened in this tab: one that is still answering is resumed as it is. */
const live = new Map<string, OpenChat>();
const listeners = new Set<() => void>();

function show(next: OpenChat) {
  current = next;
  live.set(next.id, next);
  listeners.forEach((l) => l());
}

/** It is kept when changing screen and another one starts when changing user or workshop. */
export function useOpenChat(of: string): OpenChat {
  return useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => {
      if (owner !== of) {
        owner = of;
        live.clear();
        current = blank(crypto.randomUUID());
      }
      return current;
    },
    () => SERVER,
  );
}

export const newChat = () => show(blank(crypto.randomUUID()));

/** Updates the title or whether it is shared, if it is the one on screen. */
export function updateOpen(id: string, change: Partial<Pick<OpenChat, "title" | "shared">>) {
  if (current.id === id) show({ ...current, ...change });
}

/** Opens a stored one; false if it no longer exists or cannot be seen. */
export async function openChat(id: string): Promise<boolean> {
  const before = current;
  const known = live.get(id);
  if (known && ["submitted", "streaming"].includes(known.chat.status)) {
    show(known);
    return true;
  }
  const dto = await apiGet<ChatDto>(`/assistant/chats/${id}`);
  if (!dto) return false;
  // If another one was opened while it was arriving, the last one chosen rules.
  if (current !== before) return true;
  const { title, mine, shared, ownerName, hidden } = dto;
  show({ id, chat: new Chat<UIMessage>({ id, transport, messages: dto.messages as UIMessage[] }), title, mine, shared, ownerName, hidden });
  return true;
}

export const sameAs = (open: OpenChat, c: ChatSummaryDto) => open.title === c.title && open.shared === c.shared;
