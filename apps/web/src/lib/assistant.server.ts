import { cache } from "react";
import { can, type AssistantStatusDto } from "@motorops/shared";
import type { AssistantProps } from "@/components/assistant";
import { apiGet, getMe } from "@/lib/api.server";

/** What the chat is painted with, or null if there is nothing to show: no permission, no AI connected and no way to connect one. */
export const getAssistant = cache(async (): Promise<AssistantProps | null> => {
  const me = await getMe();
  if (!can(me, "assistant.use")) return null;
  const { chat } = await apiGet<AssistantStatusDto>("/assistant/status");
  const configure = can(me, "settings.manage");
  if (!chat && !configure) return null;
  return { owner: `${me.organization.id}:${me.user.id}`, enabled: chat, configure, analytics: can(me, "analytics.view") };
});
