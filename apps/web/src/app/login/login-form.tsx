"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, TWO_FACTOR_REQUIRED, type LoginInput } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import "@/lib/zod";

/** `account` and `onEntered`: signing in again without leaving the page, with the account and workshop that were already open. */
export function LoginForm({ account, onEntered }: { account?: { email: string; organizationId: string }; onEntered?: () => void }) {
  const router = useRouter();
  const { run, pending } = useApiAction();
  const t = useTranslations("login");
  const { register, handleSubmit, setError, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: account });
  /** With the password already checked, the code is missing: everything is sent together, the session is not opened until then. */
  const [credentials, setCredentials] = useState<LoginInput | null>(null);

  function enter() {
    if (onEntered) return onEntered();
    router.replace("/");
    router.refresh();
  }

  const onSubmit = handleSubmit(async (data) => {
    const res = await run("POST", "/auth/login", data, {
      refresh: false,
      onError: ({ status, data: error }) => {
        if (status !== 401) return false;
        if (error?.code !== TWO_FACTOR_REQUIRED) {
          setError("password", { message: t("wrong") });
          return true;
        }
        setCredentials(data);
        return true;
      },
    });
    if (res.ok) enter();
  });

  if (credentials) {
    // With its own key so that it does not inherit the first step's buttons (nor their colour transition).
    return (
      <form
        key="code"
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const code = new FormData(e.currentTarget).get("code");
          if ((await run("POST", "/auth/login/code", { ...credentials, code }, { refresh: false })).ok) enter();
        }}
      >
        <FormField name="code" label={t("code")} hint={t("codeHint")}>
          <Input name="code" required minLength={6} maxLength={40} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} autoFocus />
        </FormField>
        <Button type="submit" disabled={pending}>
          {pending ? t("submitting") : t("submit")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setCredentials(null)}>
          {t("back")}
        </Button>
        <p className="text-sm text-muted-foreground">{t("lost")}</p>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <FormField name="email" label={t("email")} error={formState.errors.email?.message}>
        <Input {...register("email")} type="email" autoComplete="username" required readOnly={!!account} />
      </FormField>
      <FormField name="password" label={t("password")} error={formState.errors.password?.message}>
        <Input {...register("password")} type="password" autoComplete="current-password" required autoFocus={!!account} />
      </FormField>
      <Button type="submit" disabled={pending}>
        {pending ? t("submitting") : t("submit")}
      </Button>
      {!account && (
        <Link href="/recuperar" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          {t("forgot")}
        </Link>
      )}
    </form>
  );
}
