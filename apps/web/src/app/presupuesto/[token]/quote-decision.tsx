"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";

/** The customer accepts with their name or rejects with an optional reason. The API checks that it is still possible. */
export function QuoteDecision({ token, total, customerName }: { token: string; total: string; customerName: string }) {
  const t = useTranslations("publicQuote");
  const router = useRouter();
  const { run, pending } = useApiAction();
  const [rejecting, setRejecting] = useState(false);

  async function decide(action: "accept" | "reject", body: object) {
    const res = await run("POST", `/public/quotes/${token}/${action}`, body);
    // If it was already decided or has expired, the reloaded page explains it.
    if (res.status === 409) router.refresh();
  }

  return (
    <form
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-border"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void (rejecting ? decide("reject", { note: data.get("note") || null }) : decide("accept", { name: data.get("name") }));
      }}
    >
      <h2 className="font-medium">{t(rejecting ? "rejectTitle" : "acceptTitle")}</h2>
      {rejecting ? (
        <FormField key="note" name="note" label={t("rejectNote")}>
          <Textarea name="note" rows={3} maxLength={400} />
        </FormField>
      ) : (
        <FormField key="name" name="name" label={t("yourName")} hint={t("acceptHint", { total })}>
          <Input name="name" autoComplete="name" defaultValue={customerName} required minLength={2} maxLength={120} />
        </FormField>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={rejecting ? "destructive" : "default"} disabled={pending}>
          {t(rejecting ? "confirmReject" : "accept")}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setRejecting(!rejecting)}>
          {t(rejecting ? "back" : "reject")}
        </Button>
      </div>
    </form>
  );
}
