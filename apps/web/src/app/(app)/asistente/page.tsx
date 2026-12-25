import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { AssistantPage } from "@/components/assistant";
import { Forbidden } from "@/components/list-page";
import { pageTitle } from "@/i18n/metadata";
import { getAssistant } from "@/lib/assistant.server";
import { loadParams } from "@/lib/search-params";

export const generateMetadata = pageTitle("assistant");

export default async function Page({ searchParams }: PageProps<"/asistente">) {
  const t = await getTranslations("assistant");
  return (
    <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/asistente">, "searchParams">) {
  const [props, { chat }] = await Promise.all([getAssistant(), loadParams.assistant(searchParams)]);
  return props ? <AssistantPage {...props} chatId={chat} /> : <Forbidden what="assistant" />;
}
