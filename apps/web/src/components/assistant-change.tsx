"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, Check, X } from "lucide-react";
import type { ChangeDto, ChangeRow } from "@motorops/shared";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";
import { apiGet } from "@/lib/api.client";
import { eur, formatFullDateTime, formatDay } from "@/lib/format";

/**
 * A new record or an edit proposed by the AI, field by field. Nothing is saved until the person presses Save. What is shown is
 * written by the API with the data it is going to save, not by the model.
 */
export function ChangeCard({ id, initial = null }: { id: string; initial?: ChangeDto | null }) {
  const t = useTranslations("assistantChanges");
  const { run, pending } = useApiAction();
  const [change, setChange] = useState(initial);
  const [missing, setMissing] = useState(false);

  // It is always read: in a stored conversation it may have been decided already.
  useEffect(() => {
    if (!initial) void apiGet<ChangeDto>(`/assistant/changes/${id}`).then((c) => (c ? setChange(c) : setMissing(true)));
  }, [id, initial]);

  if (missing) return <p className="text-muted-foreground">{t("notYours")}</p>;
  if (!change) return <p className="text-muted-foreground">{t("loading")}</p>;

  async function decide(action: "save" | "discard") {
    const res = await run("POST", `/assistant/changes/${id}/${action}`, undefined, { success: action === "save" ? t("savedToast") : undefined });
    if (res.ok) setChange(res.data as unknown as ChangeDto);
  }

  const { type, action, label, rows, status, expired, notifies, path, timeZone } = change;
  return (
    <section aria-label={t(`${action}.${type}`)} className="grid gap-3 rounded-lg bg-card p-4 text-sm ring-1 ring-border">
      <h3 className="font-medium">
        {t(`${action}.${type}`)}
        {label && `: ${label}`}
      </h3>
      <dl className="grid gap-2">
        {rows.map((r) => (
          <div key={r.field} className="grid gap-0.5">
            <dt className="text-xs text-muted-foreground">{t(`fields.${r.field}` as never)}</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-x-2 break-words whitespace-pre-wrap">
              {action === "update" && (
                <>
                  <del className="min-w-0 text-muted-foreground">
                    <Value row={r} value={r.before} timeZone={timeZone} />
                  </del>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-label={t("becomes")} />
                </>
              )}
              <strong className="min-w-0 font-medium">
                <Value row={r} value={r.after} timeZone={timeZone} />
              </strong>
            </dd>
          </div>
        ))}
      </dl>
      {status === "PENDING" && !expired && (
        <>
          <p className="text-muted-foreground">{t(notifies ? "pendingNotifies" : "pending")}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => decide("save")}>
              <Check strokeWidth={1.5} aria-hidden />
              {t("save")}
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => decide("discard")}>
              <X strokeWidth={1.5} aria-hidden />
              {t("discard")}
            </Button>
          </div>
        </>
      )}
      {(status !== "PENDING" || expired) && (
        <p role="status" className="flex flex-wrap items-center gap-x-3">
          {t(expired ? "expired" : status === "SAVED" ? "saved" : "discarded")}
          {status === "SAVED" && path && (
            <a href={path} className="underline underline-offset-4">
              {t("open")}
            </a>
          )}
        </p>
      )}
    </section>
  );
}

function Value({ row: { kind }, value, timeZone }: { row: ChangeRow; value: string | null; timeZone: string }) {
  const t = useTranslations("assistantChanges");
  const enums = useTranslations("enums");
  const locale = useLocale();
  if (value === null) return t("empty");
  if (kind === "text") return value;
  if (kind === "money") return eur.format(Number(value), locale);
  if (kind === "date") return formatDay(value, locale);
  if (kind === "datetime") return formatFullDateTime(value, timeZone, locale);
  if (kind === "boolean") return t(value === "true" ? "yes" : "no");
  return enums(`${kind}.${value}` as never);
}
