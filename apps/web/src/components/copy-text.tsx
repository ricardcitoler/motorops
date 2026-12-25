"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copies a text to the clipboard and confirms it with a notice. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("common");
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => toast.success(t("copied")),
          () => toast.error(t("copyFailed")),
        )
      }
    >
      <Copy strokeWidth={1.5} aria-hidden />
      {label}
    </Button>
  );
}
