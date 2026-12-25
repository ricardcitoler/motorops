"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, CircleAlert, CircleCheck, Hourglass, MessageSquarePlus, X } from "lucide-react";
import { INSPECTION_RESULTS, INSPECTION_ZONES, type InspectionDto, type InspectionItemDto, type InspectionResult } from "@motorops/shared";
import { toJpeg } from "@/components/attachment-actions";
import { useConfirm } from "@/components/confirm-dialog";
import { CreateForm } from "@/components/create-form";
import { SectionTitle } from "@/components/section";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { apiGet } from "@/lib/api.client";
import { cn } from "@/lib/utils";

/** Colour, icon and text: never colour alone. */
const RESULT = {
  OK: { icon: CircleCheck, on: "bg-positive-soft text-positive border-positive" },
  SOON: { icon: Hourglass, on: "bg-signal-soft text-signal border-signal" },
  URGENT: { icon: CircleAlert, on: "bg-destructive/10 text-destructive border-destructive" },
} as const;

/** Inspection sheet for the tablet: each tap is saved on its own, one after another. */
export function InspectionSheet({ workOrderId, initial, canPhoto }: { workOrderId: string; initial: InspectionItemDto[]; canPhoto: boolean }) {
  const t = useTranslations("inspection");
  const te = useTranslations("enums");
  const [items, setItems] = useState(initial);
  const { run, fail } = useApiAction();
  const [finishing, setFinishing] = useState(false);
  const { confirm, dialog } = useConfirm();
  // Queued: finishing waits for the last note, and two quick taps arrive in order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const path = `/work-orders/${workOrderId}/inspection`;

  const change = (id: string, patch: (i: InspectionItemDto) => InspectionItemDto) => setItems((all) => all.map((i) => (i.id === id ? patch(i) : i)));
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.current.then(task);
    queue.current = next;
    return next;
  }

  async function save(item: InspectionItemDto, patch: Partial<Pick<InspectionItemDto, "result" | "note">>) {
    change(item.id, (i) => ({ ...i, ...patch }));
    const res = await enqueue(() => run("PATCH", `${path}/items/${item.id}`, patch, { refresh: false }));
    // If it was not saved, what is really there is shown instead of taking it for granted.
    if (!res.ok) await reload();
  }
  async function reload() {
    const data = await apiGet<InspectionDto>(path);
    if (data) setItems(data.items);
  }

  async function addPhotos(item: InspectionItemDto, files: File[]) {
    for (const original of files) {
      const file = await toJpeg(original, 2000).catch(() => null);
      if (!file) {
        fail(t("unreadable", { name: original.name }));
        continue;
      }
      const body = new FormData();
      body.append("workOrderId", workOrderId);
      body.append("inspectionItemId", item.id);
      body.append("file", file);
      const res = await enqueue(() => run("POST", "/attachments", body, { refresh: false }));
      if (res.ok && res.data?.id) change(item.id, (i) => ({ ...i, photos: [...i.photos, res.data!.id!] }));
    }
  }
  async function removePhoto(item: InspectionItemDto, id: string) {
    if (!(await confirm(t("photoDeleteConfirm"), { confirmLabel: t("photoDelete"), danger: true }))) return;
    const res = await enqueue(() => run("DELETE", `/attachments/${id}`, undefined, { refresh: false }));
    if (res.ok) change(item.id, (i) => ({ ...i, photos: i.photos.filter((p) => p !== id) }));
  }

  const done = items.filter((i) => i.result).length;
  async function finish() {
    const left = items.length - done;
    if (!(await confirm(left ? t("finishConfirmLeft", { n: left }) : t("finishConfirm"), { confirmLabel: t("finish") }))) return;
    setFinishing(true);
    await enqueue(() => run("POST", `${path}/finish`, undefined, { success: t("finished") }));
    setFinishing(false);
  }

  const own = items.filter((i) => !i.point);
  const zones: [string, InspectionItemDto[]][] = [
    ...Object.entries(INSPECTION_ZONES).map(([zone, points]): [string, InspectionItemDto[]] => [
      te(`inspectionZone.${zone as keyof typeof INSPECTION_ZONES}`),
      items.filter((i) => i.point && (points as readonly string[]).includes(i.point)),
    ]),
    [t("others"), own],
  ];

  return (
    <div className="grid gap-8">
      {zones.map(([zone, list]) => (
        <section key={zone} className="grid gap-3">
          <SectionTitle>{zone}</SectionTitle>
          {list.length > 0 && (
            <ul className="divide-y rounded-xl bg-card ring-1 ring-border">
              {list.map((item) => (
                <Point key={item.id} item={item} name={item.point ? te(`inspectionPoint.${item.point}`) : item.name!} canPhoto={canPhoto} onSave={(patch) => save(item, patch)} onPhotos={(files) => addPhotos(item, files)} onRemovePhoto={(id) => removePhoto(item, id)} />
              ))}
            </ul>
          )}
          {list === own && (
            <CreateForm endpoint={`${path}/items`} schema="createInspectionItem" title={t("addPoint")} openLabel={t("addPoint")} openVariant="outline" successText={t("pointAdded")} onSaved={() => void enqueue(reload)} fields={[{ name: "name", label: t("pointName"), required: true, hint: t("pointNameHint") }]} />
          )}
        </section>
      ))}

      {/* Always in view: how much is left and the finish button. */}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-t-xl border bg-card px-5 py-4 shadow-lg">
        <div className="grid min-w-24 flex-1 gap-2">
          <p role="status" className="tabular-nums">
            {t("progress", { done, total: items.length })}
          </p>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
        </div>
        {/* It is not disabled while a point is being saved: the note is saved on leaving it, and that same tap is the one on finish. */}
        <Button size="lg" disabled={!done || finishing} onClick={() => void finish()}>
          {t("finish")}
        </Button>
      </div>
      {dialog}
    </div>
  );
}

function Point({
  item,
  name,
  canPhoto,
  onSave,
  onPhotos,
  onRemovePhoto,
}: {
  item: InspectionItemDto;
  name: string;
  canPhoto: boolean;
  onSave: (patch: Partial<Pick<InspectionItemDto, "result" | "note">>) => Promise<void>;
  onPhotos: (files: File[]) => Promise<void>;
  onRemovePhoto: (id: string) => Promise<void>;
}) {
  const t = useTranslations("inspection");
  const te = useTranslations("enums");
  const input = useRef<HTMLInputElement>(null);
  const [noting, setNoting] = useState(false);
  const [uploading, setUploading] = useState(false);
  // What has to be repaired needs an explanation: the note opens by itself.
  const showNote = noting || !!item.note || item.result === "SOON" || item.result === "URGENT";

  return (
    <li>
    <div role="group" aria-label={name} className="grid gap-3 px-5 py-4">
      <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <p className="text-base font-medium">{name}</p>
        <div className="grid grid-cols-3 gap-2">
          {INSPECTION_RESULTS.map((r: InspectionResult) => {
            const { icon: Icon, on } = RESULT[r];
            const active = item.result === r;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={active}
                // Pressing the marked one leaves it unchecked: a tap by mistake is undone the same way.
                onClick={() => void onSave({ result: active ? null : r })}
                className={cn(
                  "flex h-12 items-center justify-center gap-2 rounded-lg border px-1 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:min-w-32",
                  active ? on : "border-input/60 bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-5 shrink-0" strokeWidth={2} aria-hidden />
                {te(`inspectionResult.${r}`)}
              </button>
            );
          })}
        </div>
      </div>

      {showNote && (
        <Textarea
          key={item.note ?? ""}
          aria-label={t("noteFor", { name })}
          placeholder={t("notePlaceholder")}
          defaultValue={item.note ?? ""}
          rows={2}
          maxLength={500}
          onBlur={(e) => {
            const note = e.target.value.trim() || null;
            if (note !== item.note) void onSave({ note });
          }}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {item.photos.map((id, n) => (
          <span key={id} className="relative size-20 overflow-hidden rounded-lg bg-muted ring-1 ring-border">
            <a href={`/api/v1/attachments/${id}`} target="_blank" rel="noreferrer">
              {/* With the session cookie: next/image would request it from the server, without it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/v1/attachments/${id}`} alt={t("photoOf", { name, n: n + 1 })} loading="lazy" className="size-full object-cover" />
            </a>
            <button type="button" aria-label={t("photoDeleteOf", { name, n: n + 1 })} onClick={() => void onRemovePhoto(id)} className="absolute top-0 right-0 grid size-9 place-items-center rounded-bl-lg bg-card/90 text-destructive">
              <X className="size-5" strokeWidth={2} aria-hidden />
            </button>
          </span>
        ))}
        {canPhoto && (
          <>
            <input
              ref={input}
              type="file"
              hidden
              multiple
              accept="image/*"
              aria-label={t("photoFor", { name })}
              onChange={async (e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                setUploading(true);
                await onPhotos(files);
                setUploading(false);
              }}
            />
            <Button type="button" variant="outline" disabled={uploading} onClick={() => input.current?.click()}>
              <Camera strokeWidth={1.5} aria-hidden />
              {uploading ? t("uploading") : t("photo")}
            </Button>
          </>
        )}
        {!showNote && (
          <Button type="button" variant="ghost" onClick={() => setNoting(true)}>
            <MessageSquarePlus strokeWidth={1.5} aria-hidden />
            {t("addNote")}
          </Button>
        )}
      </div>
    </div>
    </li>
  );
}
