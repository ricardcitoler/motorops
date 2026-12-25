"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, ScanBarcode } from "lucide-react";
import type { ReaderOptions } from "zxing-wasm/reader";
import { SideModal } from "@/components/side-modal";
import { Button, buttonVariants } from "@/components/ui/button";

// The codes that come on parts and those a workshop prints. Without ITF: with half a label in view it gives false readings.
const OPTIONS: ReaderOptions = { formats: ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "Code39", "QRCode", "DataMatrix"], maxNumberOfSymbols: 1 };
/** Time without seeing a code for showing it again to count as another unit. */
const GONE_MS = 1200;

/** The reader (WebAssembly) is downloaded from the server itself the first time the camera is opened. Safari has none built in. */
async function loadReader() {
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  await prepareZXingModule({
    overrides: { locateFile: () => new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href },
    fireImmediately: true,
  });
  return async (image: ImageData | Blob) => (await readBarcodes(image, OPTIONS))[0]?.text.trim();
}

/**
 * Button that opens the camera and hands over each code read. `onCode` returns a text to keep reading and show it,
 * or nothing if it is done and should close. Without a camera (permission denied or an address without https) a photo can be taken.
 */
export function ScanButton({ label, hint, onCode }: { label?: string; hint?: string; onCode: (code: string) => string | void | Promise<string | void> }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("scanner");
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <ScanBarcode strokeWidth={1.5} aria-hidden />
        {label ?? t("open")}
      </Button>
      <SideModal open={open} title={t("title")} description={hint} onClose={() => setOpen(false)}>
        <Scanner onCode={onCode} onClose={() => setOpen(false)} />
      </SideModal>
    </>
  );
}

function Scanner({ onCode, onClose }: { onCode: (code: string) => string | void | Promise<string | void>; onClose: () => void }) {
  const t = useTranslations("scanner");
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "insecure" | "denied" | "failed">("starting");
  const [message, setMessage] = useState("");

  const deliver = useEffectEvent(async (code: string) => {
    navigator.vibrate?.(80);
    const answer = await onCode(code);
    if (answer) setMessage(answer);
    else onClose();
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    let last = { code: "", at: 0, reads: 0 };

    async function run() {
      if (!navigator.mediaDevices) return setCamera("insecure");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      } catch {
        if (!stopped) setCamera("denied");
        return;
      }
      const el = video.current;
      if (stopped || !el) return stream.getTracks().forEach((track) => track.stop());
      el.srcObject = stream;
      await el.play().catch(() => {});
      const read = await loadReader().catch(() => null);
      if (stopped) return;
      if (!read) return setCamera("failed");
      setCamera("on");
      while (!stopped) {
        if (el.videoWidth) {
          canvas.width = el.videoWidth;
          canvas.height = el.videoHeight;
          context.drawImage(el, 0, 0);
          const code = await read(context.getImageData(0, 0, canvas.width, canvas.height)).catch(() => undefined);
          if (stopped) return;
          const now = Date.now();
          if (code) {
            last = code === last.code && now - last.at < GONE_MS ? { code, at: now, reads: last.reads + 1 } : { code, at: now, reads: 1 };
            // Two identical readings in a row: a single one may be a mistake.
            if (last.reads === 2) {
              await deliver(code);
              last.at = Date.now();
            }
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    void run();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function onPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const photo = event.target.files?.[0];
    event.target.value = ""; // The same photo again also counts.
    if (!photo) return;
    try {
      const code = await (await loadReader())(photo);
      if (!code) return setMessage(t("noCode"));
      const answer = await onCode(code);
      if (answer) setMessage(answer);
      else onClose();
    } catch {
      setMessage(t("failed"));
    }
  }

  const live = camera === "starting" || camera === "on";
  return (
    <div className="grid gap-4">
      {live ? (
        <>
          <video ref={video} muted playsInline className="aspect-[4/3] w-full rounded-xl bg-black object-contain" />
          <p className="text-sm text-muted-foreground">{t(camera === "on" ? "aim" : "starting")}</p>
        </>
      ) : (
        <p className="text-sm">{t(camera)}</p>
      )}
      <p role="status" className="min-h-6 text-base font-medium">
        {message}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onClose}>
          {t("done")}
        </Button>
        <label className={buttonVariants({ variant: "outline", className: "cursor-pointer has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50" })}>
          <Camera strokeWidth={1.5} aria-hidden />
          {t("photo")}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPhoto} />
        </label>
      </div>
    </div>
  );
}
