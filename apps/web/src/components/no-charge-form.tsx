import { useTranslations } from "next-intl";
import { CreateForm } from "@/components/create-form";

/** "Not charged": in the list of uninvoiced jobs and on the work order's page. */
export function NoChargeForm({ id }: { id: string }) {
  const t = useTranslations("uninvoiced");
  return (
    <CreateForm
      endpoint={`/work-orders/${id}/no-charge`}
      schema="noCharge"
      title={t("noCharge")}
      openLabel={t("noCharge")}
      openVariant="outline"
      successText={t("noChargeDone")}
      fields={[{ name: "reason", label: t("reason"), required: true, hint: t("reasonHint") }]}
    />
  );
}
