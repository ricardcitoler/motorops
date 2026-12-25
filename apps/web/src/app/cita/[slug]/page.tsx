import { Suspense } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { PublicBookingPageDto } from "@motorops/shared";
import { WorkshopHeader } from "@/components/workshop-header";
import { LocaleSelect } from "@/i18n/client";
import { ApiError, apiGet } from "@/lib/api.server";
import { formatLongDate, formatTime } from "@/lib/format";
import { BookingForm } from "./booking-form";

/** Customer's page to book a time, without a session: the workshop links it from its website or sends it. */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("titles"))("booking") };
}

export default function PublicBookingPage({ params }: PageProps<"/cita/[slug]">) {
  return (
    <main className="mx-auto grid w-full max-w-2xl content-start gap-6 px-4 py-8 sm:py-14">
      <Suspense fallback={<div aria-busy className="h-40 rounded-xl bg-card ring-1 ring-border" />}>
        <PublicBooking params={params} />
      </Suspense>
    </main>
  );
}

async function PublicBooking({ params }: Pick<PageProps<"/cita/[slug]">, "params">) {
  const { slug } = await params;
  const [t, locale] = await Promise.all([getTranslations("publicBooking"), getLocale()]);
  const path = `/public/bookings/${encodeURIComponent(slug)}`;
  let page: PublicBookingPageDto;
  try {
    page = await apiGet<PublicBookingPageDto>(path);
  } catch (error) {
    if (!(error instanceof ApiError) || ![404, 429].includes(error.status)) throw error;
    return (
      <div className="grid gap-2">
        <h1 className="text-2xl font-medium">{t(error.status === 404 ? "invalidTitle" : "busyTitle")}</h1>
        <p className="text-muted-foreground">{t(error.status === 404 ? "invalidText" : "busyText")}</p>
      </div>
    );
  }
  const { workshop } = page;
  const days = page.days.map((d) => ({
    date: d.date,
    label: formatLongDate(d.date, locale, { weekday: "long", day: "numeric", month: "long" }),
    slots: d.slots.map((iso) => ({ iso, time: formatTime(iso, workshop.timezone) })),
  }));

  return (
    <div className="grid gap-6">
      <div className="flex items-start justify-between gap-4">
        <WorkshopHeader workshop={workshop} logoSrc={workshop.logo && `/api/v1${path}/logo?v=${workshop.logo}`} />
        <LocaleSelect />
      </div>
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-medium">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <BookingForm path={path} days={days} />
    </div>
  );
}
