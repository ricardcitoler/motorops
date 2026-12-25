"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import type { quarterOf } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { SideModal } from "@/components/side-modal";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/** Download of the quarter for the accountant. It proposes the last finished one, which is the one to declare; `quarters[0]` is the current one. */
export function AdvisorExport({ quarters }: { quarters: ReturnType<typeof quarterOf>[] }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("advisorExport");
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Download strokeWidth={1.5} aria-hidden />
        {t("open")}
      </Button>
      <SideModal open={open} title={t("title")} description={t("hint")} onClose={() => setOpen(false)}>
        <form action="/exportar/gestoria" className="grid gap-5">
          <FormField name="trimestre" label={t("quarter")} hint={t("note")}>
            <NativeSelect name="trimestre" defaultValue={quarters[1].from} className="w-full">
              {quarters.map((q, i) => (
                <NativeSelectOption key={q.from} value={q.from}>
                  {t(i ? "option" : "current", { quarter: q.quarter, year: String(q.year) })}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormField>
          <Button type="submit" className="justify-self-start">
            <Download strokeWidth={1.5} aria-hidden />
            {t("download")}
          </Button>
        </form>
      </SideModal>
    </>
  );
}
