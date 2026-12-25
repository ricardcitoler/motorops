import { Suspense } from "react";
import Link from "next/link";
import { can } from "@motorops/shared";
import { AssistantDock, AssistantTrigger } from "@/components/assistant";
import { AppNav } from "@/components/app-nav";
import { GlobalSearch } from "@/components/global-search";
import { HelpLink } from "@/components/help-link";
import { NoticeBell } from "@/components/notice-bell";
import { Offline } from "@/components/offline";
import { SessionGate } from "@/components/session-gate";
import { SidebarMenu } from "@/components/sidebar-menu";
import { SessionMenu } from "@/components/session-menu";
import { WorkshopLogo } from "@/components/workshop-logo";
import { getMe } from "@/lib/api.server";
import { getAssistant } from "@/lib/assistant.server";
import { NAV } from "@/lib/nav";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { APP_MESSAGES, pickMessages, PUBLIC_MESSAGES } from "@/i18n/client-messages";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [t, messages] = await Promise.all([getTranslations("nav"), getMessages()]);
  return (
    <NextIntlClientProvider messages={pickMessages(messages, PUBLIC_MESSAGES, APP_MESSAGES)}>
      <div className="flex flex-1 flex-col md:flex-row">
        <SidebarMenu
          brand={
            <Link href="/" className="flex h-10 min-w-0 items-center gap-2 px-2 text-base font-semibold">
              <Suspense fallback={null}>
                <Brand />
              </Suspense>
            </Link>
          }
          notices={
            <Suspense fallback={null}>
              <Ask compact />
              <HelpLink />
              <Notices />
            </Suspense>
          }
        >
          <GlobalSearch />
          <Suspense fallback={null}>
            <Ask />
          </Suspense>
          <Suspense fallback={<p className="px-2 text-sm text-muted-foreground">{t("loading")}</p>}>
            <Sidebar />
          </Suspense>
        </SidebarMenu>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </main>
        <Suspense fallback={null}>
          <Dock />
          <Gate />
        </Suspense>
      </div>
    </NextIntlClientProvider>
  );
}

/** The workshop's logo if it has one; otherwise, the application's mark. */
async function Brand() {
  const { organization } = await getMe();
  if (organization.logo) return <WorkshopLogo src={`/api/v1/organization/logo?v=${organization.logo}`} name={organization.name} />;
  return (
    <>
      <span aria-hidden className="grid size-6 place-items-center rounded-md bg-foreground font-mono text-xs text-background">
        M
      </span>
      MotorOps
    </>
  );
}

/** The chat window. It is not shown to those who cannot use it or connect it. */
async function Dock() {
  const props = await getAssistant();
  return props && <AssistantDock {...props} />;
}

/** Its button: `compact` is the one in the phone header. */
async function Ask({ compact }: { compact?: boolean }) {
  return (
    (await getAssistant()) && (
      <div className={compact ? "md:hidden" : "contents max-md:hidden"}>
        <AssistantTrigger compact={compact} />
      </div>
    )
  );
}

async function Gate() {
  const { user, organization } = await getMe();
  return (
    <>
      <SessionGate email={user.email} organizationId={organization.id} />
      <Offline owner={`${organization.id}:${user.id}`} />
    </>
  );
}

async function Notices() {
  return <NoticeBell timeZone={(await getMe()).organization.timezone} />;
}

async function Sidebar() {
  const [me, assistant] = await Promise.all([getMe(), getAssistant()]);
  const hrefs = NAV.flatMap((s) => s.items)
    .filter((i) => (!i.permission || can(me, i.permission)) && (i.href !== "/asistente" || assistant))
    .map((i) => i.href);
  return (
    <>
      <div className="-mx-2 min-h-0 flex-1 px-2 md:overflow-y-auto">
        <AppNav hrefs={hrefs} />
      </div>
      <SessionMenu me={me} />
    </>
  );
}
