import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "./login-form";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("login");

export default async function LoginPage() {
  return (
    <AuthCard description={(await getTranslations("login"))("description")}>
      <LoginForm />
    </AuthCard>
  );
}
