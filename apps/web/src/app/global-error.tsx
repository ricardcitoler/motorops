"use client";

import { currentLocale } from "@/lib/current-locale";
import "./globals.css";

/** If even the application's layout fails there are no translations or menu: that is why the text is here, in every language. */
const TEXTS = {
  es: { title: "La aplicación no se ha podido cargar", text: "Vuelve a intentarlo; si se repite, avisa a quien administra la aplicación.", retry: "Volver a intentarlo" },
  en: { title: "The application could not be loaded", text: "Try again; if it keeps happening, tell whoever runs the application.", retry: "Try again" },
  ca: { title: "L’aplicació no s’ha pogut carregar", text: "Torna-ho a provar; si es repeteix, avisa qui administra l’aplicació.", retry: "Tornar-ho a provar" },
};

export default function GlobalError() {
  const locale = currentLocale();
  const t = TEXTS[locale];
  return (
    <html lang={locale}>
      <body className="grid min-h-dvh place-content-center justify-items-start gap-3 px-4" style={{ fontFamily: "system-ui, sans-serif" }}>
        <title>{`${t.title} · MotorOps`}</title>
        <h1 className="text-3xl font-semibold">{t.title}</h1>
        <p className="text-base text-muted-foreground">{t.text}</p>
        <button type="button" className="mt-2 h-12 rounded-lg bg-primary px-5 font-medium text-primary-foreground" onClick={() => window.location.reload()}>
          {t.retry}
        </button>
      </body>
    </html>
  );
}
