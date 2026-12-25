import { ImportPage } from "@/components/import-page";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("import");

export default function Page() {
  return <ImportPage kind="suppliers" listHref="/proveedores" />;
}
