import type { SupplierDto } from "@motorops/shared";
import type { Messages } from "next-intl";
import type { Field } from "@/components/create-form";

/** Fields for creating and editing a supplier. */
export const supplierFields = (t: (key: keyof Messages["supplierFields"]) => string, s?: SupplierDto): Field[] => [
  { name: "name", label: t("name"), required: true, wide: true, defaultValue: s?.name },
  { name: "taxId", label: t("taxId"), defaultValue: s?.taxId ?? "" },
  { name: "contactName", label: t("contactName"), defaultValue: s?.contactName ?? "" },
  { name: "phone", label: t("phone"), type: "tel", defaultValue: s?.phone ?? "" },
  { name: "email", label: t("email"), type: "email", defaultValue: s?.email ?? "" },
  { name: "leadTimeDays", label: t("leadTimeDays"), inputMode: "numeric", defaultValue: s?.leadTimeDays?.toString() ?? "" },
  { name: "paymentTermsDays", label: t("paymentTermsDays"), hint: t("paymentTermsHint"), inputMode: "numeric", defaultValue: s?.paymentTermsDays?.toString() ?? "" },
  { name: "notes", label: t("notes"), type: "textarea", wide: true, defaultValue: s?.notes ?? "" },
];
