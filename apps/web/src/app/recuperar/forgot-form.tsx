"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import "@/lib/zod";

export function ForgotForm() {
  const { run, pending } = useApiAction();
  const t = useTranslations("password");
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });
  const back = (
    <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
      {t("backToLogin")}
    </Link>
  );

  if (sent) {
    return (
      <div className="grid gap-4" role="status">
        <p className="text-sm">{t("sent")}</p>
        {back}
      </div>
    );
  }
  return (
    <form
      onSubmit={handleSubmit(async (data) => {
        if ((await run("POST", "/auth/forgot-password", data, { refresh: false })).ok) setSent(true);
      })}
      className="grid gap-4"
      noValidate
    >
      <FormField name="email" label={t("email")} error={formState.errors.email?.message}>
        <Input {...register("email")} type="email" autoComplete="username" required />
      </FormField>
      <Button type="submit" disabled={pending}>
        {t("send")}
      </Button>
      {back}
    </form>
  );
}
