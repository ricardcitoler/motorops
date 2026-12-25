"use client";

import { useState } from "react";
import { Ban, FilePlus2, Lock, LogIn, Plus, RotateCcw, RotateCw, Send, Trash2, Undo2, Users, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { HOLD_REASONS, TASK_STATUSES, zonedToUtc, type TaskStatus } from "@motorops/shared";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SideModal } from "@/components/side-modal";
import { FormField } from "@/components/form-field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { toLocalInput } from "@/lib/format";

/** Icons by name: a Server Component cannot pass a component to a client one. */
const ICONS = { trash: Trash2, ban: Ban, send: Send, plus: Plus, file: FilePlus2, mount: Wrench, release: Undo2, restore: RotateCcw, retry: RotateCw, checkin: LogIn, share: Users, lock: Lock };

export function ActionButton({
  method,
  path,
  body,
  label,
  variant = "outline",
  confirmText,
  danger,
  icon,
  redirectTo,
  idempotent,
  successText,
  onDone,
}: {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: object;
  /** Sends a new idempotencyKey per click (the button is disabled in the meantime). */
  idempotent?: boolean;
  label: string;
  variant?: "default" | "outline" | "ghost" | "destructive";
  /** Asks for confirmation in a modal before calling the API. */
  confirmText?: string;
  /** Action that destroys or cancels: red button and red confirmation. */
  danger?: boolean;
  /** Without an icon, a `danger` action carries a bin (DELETE) or a prohibition sign. */
  icon?: keyof typeof ICONS;
  redirectTo?: string;
  /** Notice on finishing; "Done · <label>" by default. */
  successText?: string;
  /** On success, instead of refreshing the page: for what was read from the browser. */
  onDone?: () => void;
}) {
  const { run, pending } = useApiAction();
  const t = useTranslations();
  const { confirm, dialog } = useConfirm();
  const Icon = ICONS[icon ?? (danger ? (method === "DELETE" ? "trash" : "ban") : "plus")];
  const showIcon = !!icon || danger;
  return (
    <span className="inline-grid gap-1">
      <Button
        variant={danger ? "destructive" : variant}
        disabled={pending}
        onClick={async () => {
          if (confirmText && !(await confirm(confirmText, { confirmLabel: label, danger }))) return;
          const res = await run(method, path, idempotent ? { ...body, idempotencyKey: crypto.randomUUID() } : body, { redirectTo, refresh: !onDone, success: successText ?? t("common.done", { label }) });
          if (res.ok) onDone?.();
        }}
      >
        {showIcon && <Icon strokeWidth={1.5} aria-hidden />}
        {label}
      </Button>
      {dialog}
    </span>
  );
}

export interface TransitionOption {
  to: string;
  label: string;
  reason: boolean;
}

/** Status change buttons. If a reason is needed (or it is a hold), asks for the data before sending. */
export function TransitionBar({ workOrderId, options }: { workOrderId: string; options: TransitionOption[] }) {
  const { run, pending } = useApiAction();
  const t = useTranslations();
  const [selected, setSelected] = useState<TransitionOption | null>(null);
  const path = `/work-orders/${workOrderId}/transitions`;

  if (options.length === 0) return null;

  if (selected) {
    const hold = selected.to === "ON_HOLD";
    return (
      <form
        className="grid max-w-md gap-3 rounded-lg border p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const res = await run("POST", path, {
            to: selected.to,
            reason: data.get("reason") || undefined,
            holdReason: data.get("holdReason") || undefined,
          }, { success: t("common.done", { label: selected.label }) });
          if (res.ok) setSelected(null);
        }}
      >
        <p className="font-medium">{selected.label}</p>
        {hold && (
          <FormField name="holdReason" label={t("actions.holdReason")}>
            <NativeSelect name="holdReason" required className="w-full">
              {HOLD_REASONS.map((r) => (
                <NativeSelectOption key={r} value={r}>
                  {t(`enums.holdReason.${r}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
        )}
        <FormField name="reason" label={selected.reason ? t("actions.reason") : t("actions.note")}>
          <Input name="reason" required={selected.reason} maxLength={500} />
        </FormField>
        <div className="flex gap-2">
          <Button type="submit" size="sm" variant={selected.to === "CANCELLED" ? "danger" : "default"} disabled={pending}>
            {selected.to === "CANCELLED" ? t("actions.cancelWorkOrder") : t("common.confirm")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(null)}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {options.map((o, i) => (
          <Button
            key={o.to}
            variant={o.to === "CANCELLED" ? "destructive" : i === 0 ? "default" : "outline"}
            disabled={pending}
            onClick={() => (o.reason || o.to === "ON_HOLD" || o.to === "APPROVED" ? setSelected(o) : run("POST", path, { to: o.to }, { success: t("common.done", { label: o.label }) }))}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function TaskStatusSelect({ workOrderId, taskId, status, label }: { workOrderId: string; taskId: string; status: TaskStatus; label: string }) {
  const { run, pending } = useApiAction();
  const t = useTranslations();
  return (
    <span className="inline-grid gap-1">
      <NativeSelect
        size="sm"
        className="min-w-32"
        aria-label={t("actions.taskStatus", { task: label })}
        defaultValue={status}
        key={status}
        disabled={pending}
        onChange={async (e) => {
          const select = e.currentTarget;
          if (!(await run("PATCH", `/work-orders/${workOrderId}/tasks/${taskId}`, { status: select.value }, { success: `${label}: ${t(`enums.taskStatus.${select.value as TaskStatus}`)}` })).ok) select.value = status;
        }}
      >
        {TASK_STATUSES.map((s) => (
          <NativeSelectOption key={s} value={s}>
            {t(`enums.taskStatus.${s}`)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </span>
  );
}

export function DiagnosisEditor({ workOrderId, diagnosis }: { workOrderId: string; diagnosis: string | null }) {
  const { run, pending } = useApiAction();
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <div className="grid justify-items-start gap-2">
        <p className="whitespace-pre-wrap">{diagnosis ?? <span className="text-muted-foreground">{t("actions.noDiagnosis")}</span>}</p>
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          {diagnosis ? t("actions.editDiagnosis") : t("actions.writeDiagnosis")}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="grid max-w-xl gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("diagnosis");
        if ((await run("PATCH", `/work-orders/${workOrderId}`, { diagnosis: value }, { success: t("actions.diagnosisSaved") })).ok) setEditing(false);
      }}
    >
      <FormField name="diagnosis" label={t("actions.diagnosis")}>
        <Textarea name="diagnosis" defaultValue={diagnosis ?? ""} rows={4} maxLength={5000} />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {t("common.save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}

/** Time correction (clock-in or session): start/end in workshop time and a mandatory reason. */
export function CorrectionForm({
  path,
  startField,
  endField,
  start,
  end,
  timeZone,
  label,
}: {
  path: string;
  startField: string;
  endField: string;
  start: string;
  end: string | null;
  timeZone: string;
  label: string;
}) {
  const { run, pending } = useApiAction();
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {t("actions.correct")}
      </Button>
      <SideModal open={open} title={label} onClose={() => setOpen(false)}>
    <form
      className="grid gap-4"
      aria-label={label}
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const body: Record<string, string> = { reason: String(data.get("reason") ?? "") };
        for (const field of [startField, endField]) {
          const value = String(data.get(field) ?? "");
          if (value) body[field] = zonedToUtc(value, timeZone);
        }
        if ((await run("PATCH", path, body, { success: t("actions.correctionSaved") })).ok) setOpen(false);
      }}
    >
      <div className="grid gap-4">
        <FormField name={startField} label={t("actions.start")}>
          <Input type="datetime-local" name={startField} defaultValue={toLocalInput(start, timeZone)} required />
        </FormField>
        <FormField name={endField} label={t("actions.end")}>
          <Input type="datetime-local" name={endField} defaultValue={end ? toLocalInput(end, timeZone) : ""} />
        </FormField>
      </div>
      <FormField name="reason" label={t("actions.correctionReason")}>
        <Input name="reason" required minLength={3} maxLength={500} />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {t("actions.saveCorrection")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
      </SideModal>
    </>
  );
}
