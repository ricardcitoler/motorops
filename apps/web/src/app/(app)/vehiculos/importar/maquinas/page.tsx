import { ImportVehicles } from "@/components/import-vehicles";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("import");

export default function Page() {
  return <ImportVehicles kind="machines" />;
}
