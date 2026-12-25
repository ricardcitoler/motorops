"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eraser, PenLine } from "lucide-react";
import { createSignatureSchema, type SignatureKind } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import * as z from "zod";
import "@/lib/zod";

type Fields = { signerName: string; signerTaxId: string; odometer: string; damages: string };
const text = (v: string) => v.trim() || null;
const toBody = (v: Fields) => ({ signerName: v.signerName, signerTaxId: text(v.signerTaxId), odometer: text(v.odometer), damages: text(v.damages) });
// The stroke and the type are not form fields: the rest is validated with the API's schema.
const fieldsSchema = z.preprocess((v) => toBody(v as Fields), createSignatureSchema.omit({ kind: true, image: true })) as unknown as z.ZodType<Fields, Fields>;

/** Signature with a finger or stylus on a tablet: pointer events on a canvas, exported as a reduced PNG. */
export function SignatureCapture({
  endpoint,
  back,
  kind,
  terms,
  defaults,
  hours,
}: {
  /** Where it is sent and where it returns to. */
  endpoint: string;
  back: string;
  /** For a work order: reception or delivery. Without it, it is the job sheet: remarks and no meter. */
  kind?: SignatureKind;
  terms: string;
  defaults: { signerName: string; odometer?: number | null };
  /** The meter counts hours (a machine), not kilometres. */
  hours?: boolean;
}) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [signed, setSigned] = useState(false);
  const { run, pending, fail } = useApiAction();
  const t = useTranslations("signature");
  const { register, handleSubmit, getValues, formState } = useForm<Fields>({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { signerName: defaults.signerName, signerTaxId: "", odometer: defaults.odometer?.toString() ?? "", damages: "" },
  });
  const errors = formState.errors;

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = point(e);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    setSigned(true);
  }

  function clear() {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setSigned(false);
  }

  async function send() {
    if (!signed) return fail(t("missing"));
    const { odometer, damages, ...signer } = toBody(getValues());
    const body = kind ? { kind, ...signer, odometer, damages } : { ...signer, remarks: damages };
    const res = await run("POST", endpoint, { ...body, image: canvas.current!.toDataURL("image/png") }, { refresh: false, success: t("saved") });
    if (!res.ok) return;
    router.push(back);
    router.refresh();
  }

  return (
    <form onSubmit={(e) => handleSubmit(send)(e)} className="grid max-w-3xl gap-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="signerName" label={t("signerName")} error={errors.signerName?.message}>
          <Input {...register("signerName")} required autoComplete="off" />
        </FormField>
        <FormField name="signerTaxId" label={t("signerTaxId")} error={errors.signerTaxId?.message}>
          <Input {...register("signerTaxId")} autoComplete="off" />
        </FormField>
        {kind && (
        <FormField name="odometer" label={hours ? t("hours") : t("odometer")} error={errors.odometer?.message}>
          <Input {...register("odometer")} inputMode="numeric" />
        </FormField>
        )}
        <FormField name="damages" label={kind ? t("damages") : t("remarks")} error={errors.damages?.message} className="sm:col-span-2">
          <Textarea {...register("damages")} rows={3} placeholder={t("noRemarks")} />
        </FormField>
      </div>

      <p className="rounded-lg bg-muted px-4 py-3 text-sm leading-relaxed">{terms}</p>

      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <Label>{t("signature")}</Label>
          <Button type="button" variant="ghost" onClick={clear} disabled={!signed}>
            <Eraser strokeWidth={1.5} aria-hidden />
            {t("clear")}
          </Button>
        </div>
        {/* The stroke is always black on white, also in the dark theme: it is what goes to the PDF. */}
        <canvas
          ref={canvas}
          width={900}
          height={300}
          aria-label={t("area")}
          className="aspect-[3/1] w-full touch-none rounded-xl bg-white ring-1 ring-border"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (last.current = null)}
          onPointerCancel={() => (last.current = null)}
        />
      </div>

      <div>
        <Button type="submit" size="lg" disabled={pending}>
          <PenLine strokeWidth={1.5} aria-hidden />
          {pending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
