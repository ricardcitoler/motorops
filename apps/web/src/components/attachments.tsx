import Link from "next/link";
import { FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { can, type AttachmentDto, type AttachmentOwner } from "@motorops/shared";
import { AttachmentDelete, AttachmentUpload } from "@/components/attachment-actions";
import { SectionHead } from "@/components/section";
import { apiGet, getMe } from "@/lib/api.server";
import { formatDateTime } from "@/lib/format";

/** Photos and files of a work order or a vehicle (which also gathers those of its work orders). */
export async function Attachments({ owner, readOnly = false }: { owner: AttachmentOwner; /** Already signed: they are neither added nor deleted. */ readOnly?: boolean }) {
  const [me, t, items] = await Promise.all([
    getMe(),
    getTranslations("attachments"),
    apiGet<AttachmentDto[]>(`/attachments?${new URLSearchParams(owner as Record<string, string>)}`),
  ]);
  return (
    <div className="grid gap-3">
      <SectionHead title={t("title")} count={items.length}>
        {!readOnly && can(me, "attachments.manage") && <AttachmentUpload owner={owner} />}
      </SectionHead>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((a) => (
            <li key={a.id} className="grid min-w-0 content-start overflow-hidden rounded-xl bg-card ring-1 ring-border">
              <a href={`/api/v1/attachments/${a.id}`} target="_blank" rel="noreferrer" title={a.filename} className="grid aspect-4/3 place-items-center bg-muted transition-opacity hover:opacity-90">
                {a.mimeType === "application/pdf" ? (
                  <FileText className="size-8 text-muted-foreground" strokeWidth={1.5} aria-label={a.filename} />
                ) : (
                  // The image needs the session cookie: next/image would request it from the server, without it.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/v1/attachments/${a.id}`} alt={a.filename} loading="lazy" className="size-full min-h-0 object-cover" />
                )}
              </a>
              <div className="flex items-start gap-1 p-3 text-xs text-muted-foreground">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="truncate text-sm text-foreground">{a.filename}</p>
                  <p className="truncate">{a.uploadedByName}</p>
                  <p>{formatDateTime(a.createdAt, me.organization.timezone)}</p>
                  {owner.vehicleId && a.workOrderId && (
                    <Link href={`/ordenes/${a.workOrderId}`} className="w-fit font-mono underline-offset-4 hover:underline">
                      {a.workOrderCode}
                    </Link>
                  )}
                </div>
                {!readOnly && a.canDelete && <AttachmentDelete id={a.id} filename={a.filename} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
