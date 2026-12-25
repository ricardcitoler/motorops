import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth-card";
import { pageTitle } from "@/i18n/metadata";
import { ResetForm } from "./reset-form";

export const generateMetadata = pageTitle("reset");

export default async function ResetPage() {
  return (
    <AuthCard description={(await getTranslations("password"))("resetHint")}>
      <ResetForm />
    </AuthCard>
  );
}
