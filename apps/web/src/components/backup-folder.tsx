"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-text";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const never = () => () => {};
const WAIT_MS = 5 * 60_000;

/**
 * Chooses where backups are kept. The browser cannot see the server's folders, so the button opens the Windows dialog through a
 * link that infra/backup-folder.mjs registers: it only works on that same computer. Anywhere else, the steps to do it there.
 */
export function BackupFolder({ folder, program, button }: { folder: string | null; program: string | null; button: boolean }) {
  const t = useTranslations("backupFolder");
  const router = useRouter();
  const here = useSyncExternalStore(never, () => ["localhost", "127.0.0.1"].includes(location.hostname), () => false);
  const [waiting, setWaiting] = useState(false);
  const shown = useRef(folder);

  useEffect(() => {
    if (shown.current === folder) return;
    shown.current = folder;
    setWaiting(false);
    if (folder) toast.success(t("done", { folder }));
  }, [folder, t]);

  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(() => router.refresh(), 5000);
    const stop = setTimeout(() => setWaiting(false), WAIT_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  const steps = (
    <div className="grid gap-3">
      <ol className="list-decimal pl-5">
        <li>
          {t(program ? "step1" : "step1Unknown")}
          {program && <code className="mt-1 block font-mono break-all">{program}</code>}
        </li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>
      {program && here && (
        <div>
          <CopyButton text={program} label={t("copyPath")} />
        </div>
      )}
      {!button && <p>{t("nextTime")}</p>}
    </div>
  );

  if (!here || !button) return steps;
  return (
    <div className="grid gap-3">
      <div>
        <a href="motorops-backups:choose" onClick={() => setWaiting(true)} className={cn(buttonVariants({ variant: folder ? "outline" : "default" }), "no-underline!")}>
          <FolderOpen strokeWidth={1.5} aria-hidden />
          {t(folder ? "change" : "choose")}
        </a>
      </div>
      <p role="status">{t(waiting ? "waiting" : "hint")}</p>
      <details>
        <summary className="cursor-pointer underline underline-offset-4">{t("nothing")}</summary>
        <div className="mt-2">{steps}</div>
      </details>
    </div>
  );
}
