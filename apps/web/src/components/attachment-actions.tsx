"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TYPES, type AttachmentOwner } from "@motorops/shared";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";

/** Photo reduced to JPEG before uploading: it weighs less and loses the phone's metadata (location included). */
export async function toJpeg(file: File, maxSide: number): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("toBlob");
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

export function AttachmentUpload({ owner }: { owner: AttachmentOwner }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { run, fail } = useApiAction();
  const t = useTranslations("attachments");
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);

  async function upload(files: File[]) {
    let done = 0;
    for (const [i, original] of files.entries()) {
      setProgress({ n: i + 1, total: files.length });
      const file = await (original.type.startsWith("image/") ? toJpeg(original, 2000) : Promise.resolve(original)).catch(() => null);
      if (!file) {
        fail(t("unreadable", { name: original.name }));
        continue;
      }
      if (file.size > ATTACHMENT_MAX_BYTES) {
        fail(t("tooBig", { name: original.name }));
        continue;
      }
      const body = new FormData();
      for (const [key, value] of Object.entries(owner)) body.append(key, value);
      body.append("file", file);
      if ((await run("POST", "/attachments", body, { refresh: false })).ok) done++;
    }
    setProgress(null);
    if (done) {
      toast.success(t("uploaded", { n: done }));
      router.refresh();
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ATTACHMENT_TYPES.join(",")}
        aria-label={t("add")}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void upload(files);
        }}
      />
      <Button variant="outline" disabled={!!progress} onClick={() => input.current?.click()}>
        <ImagePlus strokeWidth={1.5} aria-hidden />
        {progress ? t("uploading", progress) : t("add")}
      </Button>
    </>
  );
}

export function AttachmentDelete({ id, filename }: { id: string; filename: string }) {
  const { run, pending } = useApiAction();
  const { confirm, dialog } = useConfirm();
  const t = useTranslations("attachments");
  const label = t("delete", { name: filename });
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="-mt-1 -mr-1 shrink-0 text-muted-foreground hover:text-destructive"
        aria-label={label}
        title={label}
        disabled={pending}
        onClick={async () => (await confirm(t("deleteConfirm", { name: filename }), { confirmLabel: t("deleteShort"), danger: true })) && run("DELETE", `/attachments/${id}`, undefined, { success: t("deleted") })}
      >
        <Trash2 strokeWidth={1.5} aria-hidden />
      </Button>
      {dialog}
    </>
  );
}
