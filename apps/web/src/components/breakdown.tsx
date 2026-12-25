"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { Breakdown, Mechanism } from "@/lib/mechanism/mechanism";

/** An error page: the message and the way out first, and beside it (below on a phone) the broken-down machine. */
export function BreakdownPage({ kind, children, ...props }: { kind: Breakdown } & React.ComponentProps<"div">) {
  return (
    <div {...props} className="mx-auto grid w-full max-w-6xl flex-1 content-center items-center gap-x-10 gap-y-6 px-4 py-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="grid justify-items-start gap-3">{children}</div>
      <BreakdownFigure kind={kind} />
    </div>
  );
}

/**
 * The drawing is downloaded separately, only when there is an error: these pages travel with all the others. If it does not arrive, because
 * the web server is not responding either, its gap stays and the message can still be read.
 */
function BreakdownFigure({ kind }: { kind: Breakdown }) {
  const t = useTranslations("errors");
  const host = useRef<HTMLDivElement>(null);
  const mechanism = useRef<Mechanism>(null);
  const [ready, setReady] = useState(false);
  const [fixed, setFixed] = useState(false);

  useEffect(() => {
    let gone = false;
    import("@/lib/mechanism/mechanism")
      .then(({ mountMechanism }) => {
        if (gone || !host.current) return;
        mechanism.current = mountMechanism(host.current, kind);
        setReady(true);
      })
      .catch(() => {});
    return () => {
      gone = true;
      mechanism.current?.stop();
      mechanism.current = null;
      setReady(false);
      setFixed(false);
    };
  }, [kind]);

  const figure = <div ref={host} className={`aspect-[640/425] w-full transition-opacity duration-500 ${ready ? "" : "opacity-0"}`} />;
  if (kind !== "missing") return figure;
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={() => setFixed(mechanism.current?.toggle() ?? false)}
      className="group grid w-full cursor-pointer gap-1 rounded-xl text-center text-sm text-muted-foreground"
    >
      {figure}
      <span aria-live="polite" className={ready ? "group-hover:text-foreground" : "invisible"}>
        {t(fixed ? "figureFixed" : "figureMissing")}
      </span>
    </button>
  );
}

export function GoBack() {
  const t = useTranslations("errors");
  return (
    <Button size="lg" variant="outline" onClick={() => window.history.back()}>
      <ArrowLeft aria-hidden /> {t("back")}
    </Button>
  );
}
