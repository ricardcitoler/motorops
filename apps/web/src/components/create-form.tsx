"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { zonedToUtc } from "@motorops/shared";
import { ScanButton } from "@/components/barcode-scanner";
import { EntityPicker, type PickerName } from "@/components/entity-picker";
import { FormField, useSchemaMessage } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { FORM_SCHEMAS, type FormSchemaName } from "@/lib/form-schemas";
import * as z from "zod";
import "@/lib/zod";

export interface Field {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "tel" | "number" | "date" | "datetime-local" | "select" | "textarea" | "picker";
  required?: boolean;
  wide?: boolean;
  hint?: string;
  inputMode?: "decimal" | "numeric";
  autoComplete?: string;
  defaultValue?: string;
  /** For type "select". An option with value "" is the same as not sending the field. */
  options?: { value: string; label: string }[];
  /** For type "picker": which list is searched (see `components/entity-picker.tsx`). */
  picker?: PickerName;
  /** For type "picker": what is already chosen, to show it without having to search for it. */
  pickerLabel?: string;
  /** It can be filled in by reading a barcode with the camera. */
  scan?: boolean;
}

type Values = Record<string, string>;

/**
 * Generic create or edit form with React Hook Form. Creating (POST) sends the non-empty fields (plus `extra`); editing
 * (PATCH) sends them all, and an emptied field goes as null to clear it. With `schema`, it validates in the browser with the
 * same Zod schema as the API and shows the error under each field; the API validates again. The API's success and error come out in a notice.
 */
export function CreateForm({
  endpoint,
  title,
  openLabel,
  submitLabel,
  successText,
  fields,
  schema,
  extra = {},
  timeZone,
  redirectTo,
  idempotent,
  openVariant = "default",
  className,
  method = "POST",
  defaultOpen = false,
  icon = true,
  onSaved,
}: {
  endpoint: string;
  method?: "POST" | "PATCH";
  title: string;
  openLabel: string;
  /** Text of the submit button; "Save" by default. */
  submitLabel?: string;
  successText: string;
  fields: Field[];
  /** The API's schema for this submission (see `lib/form-schemas.ts`). */
  schema?: FormSchemaName;
  extra?: Record<string, string>;
  /** Workshop's time zone: datetime-local fields are sent as UTC instants. */
  timeZone?: string;
  /** After saving, navigate here; `{id}` is replaced by the returned id. */
  redirectTo?: string;
  /** Adds a new idempotencyKey each time it is opened: resending the same form does not duplicate the movement. */
  idempotent?: boolean;
  openVariant?: "default" | "outline";
  /** Classes of the closed button: e.g. aligning it with the search box in the filter row. */
  className?: string;
  /** Open on load: e.g. the edit the URL asks for. */
  defaultOpen?: boolean;
  /** false: without the "+", when the form does not create anything (e.g. closing a contract). */
  icon?: boolean;
  /** On saving, instead of refreshing the page: for what was read from the browser. */
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const { run, pending } = useApiAction();
  const t = useTranslations("common");

  /** What is sent to the API, also what the schema validates. */
  function toBody(values: Values) {
    const body: Record<string, string | null> = {};
    for (const f of fields) {
      const value = values[f.name] ?? "";
      if (value.trim() === "") {
        if (method === "PATCH") body[f.name] = null;
        continue;
      }
      body[f.name] = f.type === "datetime-local" && timeZone ? zonedToUtc(value, timeZone) : value;
    }
    return { ...body, ...extra, ...(idempotent && { idempotencyKey }) };
  }

  // Only the fields with an initial value: a select without one keeps its first option, which it reads from the DOM.
  const defaults = () => Object.fromEntries(fields.filter((f) => f.defaultValue !== undefined).map((f) => [f.name, f.defaultValue!]));
  const form = useForm<Values>({
    defaultValues: defaults(),
    resolver: schema ? zodResolver(z.preprocess((v) => toBody(v as Values), FORM_SCHEMAS[schema]) as unknown as z.ZodType<Values, Values>) : undefined,
  });
  const { errors } = form.formState;
  const message = useSchemaMessage();
  // Errors of fields that are not in the form (the fixed ones in `extra`) or of the whole form.
  const other = Object.entries(errors as FieldErrors)
    .filter(([name]) => !fields.some((f) => f.name === name))
    .map(([, e]) => e?.message)
    .filter(Boolean);

  // handleSubmit only lets through what the schema validates; the body is sent untransformed and the API validates it again.
  const onSubmit = form.handleSubmit(async () => {
    const res = await run(method, endpoint, toBody(form.getValues()), { redirectTo, refresh: !onSaved, success: successText });
    if (!res.ok) return;
    setOpen(false);
    onSaved?.();
  });

  return (
    <div className={className}>
      <Button
        variant={openVariant}
        onClick={() => {
          // With the current values: after a refresh they may have changed (e.g. what is left to collect).
          form.reset(defaults());
          setIdempotencyKey(crypto.randomUUID());
          setOpen(true);
        }}
      >
        {icon && (method === "PATCH" ? <Pencil strokeWidth={1.5} aria-hidden /> : <Plus strokeWidth={1.5} aria-hidden />)}
        {openLabel}
      </Button>
      <SideModal open={open} title={title} onClose={() => setOpen(false)}>
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          {fields.some((f) => f.required) && <p className="text-sm text-muted-foreground">{t("requiredHint")}</p>}
          {fields.map((f) => (
            <FormField key={f.name} name={f.name} label={f.label} hint={f.hint} error={errors[f.name]?.message} required={f.required}>
              <FieldControl field={f} form={form} />
            </FormField>
          ))}
          {other.length > 0 && (
            <Alert variant="destructive" aria-live="polite">
              <AlertDescription>{other.map((m) => message(m as string)).join(" · ")}</AlertDescription>
            </Alert>
          )}
          {/* Always in view, even if the form is longer than the screen. */}
          <div className="sticky -bottom-5 -mx-5 -mb-5 flex gap-2 border-t bg-card px-5 py-4">
            <Button type="submit" disabled={pending}>
              {pending ? t("saving") : submitLabel ?? t("save")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </SideModal>
    </div>
  );
}

/** The id and aria-* come from FormField. */
function FieldControl({
  field: f,
  form,
  ...aria
}: {
  field: Field;
  form: ReturnType<typeof useForm<Values>>;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const register = form.register;
  if (f.type === "picker" && f.picker) {
    // The id goes to the hidden input through `register`; the visible one is the search box.
    form.register(f.name, { required: f.required });
    return (
      <EntityPicker
        {...aria}
        name={f.name}
        picker={f.picker}
        required={f.required}
        label={f.pickerLabel}
        value={form.watch(f.name) ?? ""}
        onChange={(id) => form.setValue(f.name, id, { shouldValidate: form.formState.isSubmitted })}
      />
    );
  }
  const common = { ...aria, ...register(f.name), required: f.required };
  if (f.type === "textarea") return <Textarea {...common} rows={3} />;
  if (f.type === "select") {
    return (
      <NativeSelect {...common} className="w-full">
        {f.options?.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  }
  const input = <Input {...common} type={f.type ?? "text"} inputMode={f.inputMode} autoComplete={f.autoComplete} />;
  if (!f.scan) return input;
  return (
    <div className="flex gap-2">
      {input}
      <ScanButton onCode={(code) => form.setValue(f.name, code, { shouldDirty: true })} />
    </div>
  );
}
