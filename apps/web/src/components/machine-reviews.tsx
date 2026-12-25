import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileText } from "lucide-react";
import type { ReviewDto } from "@motorops/shared";
import { apiGet } from "@/lib/api.server";
import { formatDay } from "@/lib/format";
import { ActionButton } from "@/components/actions";
import { DataTable } from "@/components/data-table";
import { DotBadge } from "@/components/dot-badge";
import { ListToolbar, SectionTitle } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";

/** Result of a review: unfinished, can work or do not use. */
export async function ReviewBadge({ review }: { review: ReviewDto }) {
  const t = await getTranslations();
  return <DotBadge tone={!review.verdict ? "wait" : review.verdict === "FIT" ? "done" : "error"}>{review.verdict ? t(`enums.reviewVerdict.${review.verdict}`) : t("reviews.open")}</DotBadge>;
}

/** History of a forklift's periodic reviews, on the page of the workshop's machine or the customer's. */
export async function MachineReviews({ target, service }: { target: { machineId: string } | { vehicleId: string }; service: boolean }) {
  const [t, reviews] = await Promise.all([getTranslations("reviews"), apiGet<ReviewDto[]>(`/fleet/reviews?${new URLSearchParams(target)}`)]);
  const open = reviews.some((r) => !r.verdict);
  return (
    <div className="grid gap-3">
      <ListToolbar>
        <SectionTitle>{t("section")}</SectionTitle>
        {service && !open && <ActionButton method="POST" path="/fleet/reviews" body={target} label={t("new")} icon="plus" redirectTo="/flota/revisiones/{id}" successText={t("created")} />}
      </ListToolbar>
      <DataTable
        rows={reviews}
        rowKey={(r) => r.id}
        empty={t("empty")}
        columns={[
          {
            header: t("sheet"),
            cell: (r) => (
              <Link href={`/flota/revisiones/${r.id}`} className="font-mono underline-offset-4 hover:underline">
                {r.code}
              </Link>
            ),
          },
          { header: t("date"), cell: (r) => r.reviewedOn && formatDay(r.reviewedOn) },
          { header: t("result"), cell: (r) => <ReviewBadge review={r} /> },
          { header: t("defects"), kind: "number", cell: (r) => r.checks.filter((c) => c.result === "DEFECT").length },
          { header: t("next"), cell: (r) => r.nextDueOn && formatDay(r.nextDueOn) },
          { header: t("by"), cell: (r) => r.byName },
          {
            header: "",
            kind: "actions",
            cell: (r) =>
              r.verdict && (
                <a href={`/api/v1/fleet/reviews/${r.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <FileText strokeWidth={1.5} aria-hidden />
                  PDF
                </a>
              ),
          },
        ]}
      />
    </div>
  );
}
