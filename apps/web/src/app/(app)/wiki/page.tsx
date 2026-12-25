import { redirect } from "next/navigation";
import { WIKI_PAGES } from "@motorops/shared";

export default function WikiPage() {
  redirect(`/wiki/${WIKI_PAGES[0].slug}`);
}
