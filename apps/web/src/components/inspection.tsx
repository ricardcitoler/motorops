import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { InspectionItemDto, InspectionResult } from "@motorops/shared";
import { DotBadge, type Tone } from "@/components/dot-badge";

export const INSPECTION_TONE = { OK: "done", SOON: "wait", URGENT: "error" } as const satisfies Record<InspectionResult, Tone>;

/** Finished sheet, as the customer and also the workshop read it: first what is urgent, and what is fine at the end and folded. */
export async function InspectionReport({ items, photoPath, locale }: { items: InspectionItemDto[]; photoPath: string; locale: Locale }) {
  const [t, te] = await Promise.all([getTranslations({ locale, namespace: "inspection" }), getTranslations({ locale, namespace: "enums" })]);
  const name = (i: InspectionItemDto) => (i.point ? te(`inspectionPoint.${i.point}`) : i.name!);
  const of = (result: InspectionResult) => items.filter((i) => i.result === result);
  const good = of("OK");
  // What is fine and has no note or photos does not need its own card.
  const plain = good.filter((i) => !i.note && !i.photos.length);
  const card = (i: InspectionItemDto) => (
    <li key={i.id} className="grid gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 font-medium break-words">{name(i)}</p>
        <DotBadge tone={INSPECTION_TONE[i.result!]}>{te(`inspectionResult.${i.result!}`)}</DotBadge>
      </div>
      {i.note && <p className="break-words whitespace-pre-line">{i.note}</p>}
      {i.photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {i.photos.map((id, n) => (
            <li key={id}>
              <a href={`${photoPath}/${id}`} target="_blank" rel="noreferrer" className="block aspect-4/3 overflow-hidden rounded-lg bg-muted ring-1 ring-border">
                {/* The browser requests it, with its session or the customer's link: next/image would request it from the server. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${photoPath}/${id}`} alt={t("photoOf", { name: name(i), n: n + 1 })} loading="lazy" className="size-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
  return (
    <div className="divide-y rounded-xl bg-card ring-1 ring-border">
      {plain.length < items.length && <ul className="divide-y">{[...of("URGENT"), ...of("SOON"), ...good.filter((i) => !plain.includes(i))].map(card)}</ul>}
      {plain.length > 0 && (
        <details className="group px-5 py-4" open={plain.length === items.length}>
          <summary className="w-fit cursor-pointer text-positive">{t("fine", { n: plain.length })}</summary>
          <p className="mt-2 text-sm text-muted-foreground">{plain.map(name).join(" · ")}</p>
        </details>
      )}
    </div>
  );
}

export async function InspectionCounts({ items }: { items: InspectionItemDto[] }) {
  const t = await getTranslations("inspection");
  const n = (result: InspectionResult) => items.filter((i) => i.result === result).length;
  return (
    <span className="flex flex-wrap gap-2">
      {(["URGENT", "SOON", "OK"] as const).map((r) => n(r) > 0 && <DotBadge key={r} tone={INSPECTION_TONE[r]}>{t(`count.${r}`, { n: n(r) })}</DotBadge>)}
    </span>
  );
}
