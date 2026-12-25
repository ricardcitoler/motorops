"use client";

import { Toaster as Sonner } from "sonner";

/** The app's notices. Colours come from the theme's tokens, so they follow light or dark mode. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      richColors
      // Twice the usual: it leaves time to read it.
      duration={8000}
      toastOptions={{ classNames: { toast: "font-sans !text-sm !font-medium", description: "!text-muted-foreground" } }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--success-bg": "color-mix(in oklab, var(--positive) 12%, var(--popover))",
          "--success-text": "var(--positive)",
          "--success-border": "color-mix(in oklab, var(--positive) 40%, var(--popover))",
          "--error-bg": "color-mix(in oklab, var(--destructive) 10%, var(--popover))",
          "--error-text": "var(--destructive)",
          "--error-border": "color-mix(in oklab, var(--destructive) 40%, var(--popover))",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
    />
  );
}
