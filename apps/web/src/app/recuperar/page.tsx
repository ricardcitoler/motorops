import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth-card";
import { pageTitle } from "@/i18n/metadata";
import { ForgotForm } from "./forgot-form";

export const generateMetadata = pageTitle("forgot");

export default async function ForgotPage() {
  return (
    <AuthCard description={(await getTranslations("password"))("forgotHint")}>
      <ForgotForm />
    </AuthCard>
  );
}
