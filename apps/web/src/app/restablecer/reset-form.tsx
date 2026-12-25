"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { newPasswordSchema, type ResetPasswordInput } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import * as z from "zod";
import "@/lib/zod";

const schema = z.object({ newPassword: newPasswordSchema });

export function ResetForm() {
  const { run, pending, fail } = useApiAction();
  const t = useTranslations("password");
  const [done, setDone] = useState(false);
  const { register, handleSubmit, formState } = useForm<Pick<ResetPasswordInput, "newPassword">>({ resolver: zodResolver(schema) });

  if (done) {
    return (
      <div className="grid gap-4" role="status">
        <p className="text-sm">{t("changed")}</p>
        <Link href="/login" className={buttonVariants()}>
          {t("goToLogin")}
        </Link>
      </div>
    );
  }
  return (
    <form
      onSubmit={handleSubmit(async ({ newPassword }) => {
        // The token comes in the link's fragment: the web server never receives it in the address.
        const token = window.location.hash.slice(1);
        if (token.length < 20) return void fail(t("badLink"));
        if ((await run("POST", "/auth/reset-password", { token, newPassword }, { refresh: false })).ok) setDone(true);
      })}
      className="grid gap-4"
      noValidate
    >
      <FormField name="newPassword" label={t("newPassword")} hint={t("rule")} error={formState.errors.newPassword?.message}>
        <Input {...register("newPassword")} type="password" autoComplete="new-password" required />
      </FormField>
      <Button type="submit" disabled={pending}>
        {t("save")}
      </Button>
      <Link href="/recuperar" className={buttonVariants({ variant: "ghost" })}>
        {t("askAgain")}
      </Link>
    </form>
  );
}
