"use client";

import { useEffect, useState } from "react";
import { ALargeSmall } from "lucide-react";
import { useTranslations } from "next-intl";
import { LocaleSelect } from "@/i18n/client";
import { Button } from "@/components/ui/button";

const THEMES = ["system", "light", "dark"] as const;
const SIZES = ["normal", "large", "xlarge"] as const;
const HELP = ["on", "off"] as const;
type Theme = (typeof THEMES)[number];
type Size = (typeof SIZES)[number];
type Help = (typeof HELP)[number];

/** The same as the <head> script does before painting (see app/layout.tsx). */
function apply(theme: Theme, size: Size) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  root.dataset.text = size;
}

/** "Pantalla" (Display): text size, theme, help button and language, with their names in view. They are stored in this browser. */
export function DisplayMenu() {
  const [theme, setTheme] = useState<Theme>("system");
  const [size, setSize] = useState<Size>("normal");
  const [help, setHelp] = useState<Help>("on");
  const t = useTranslations("display");
  const common = useTranslations("common");

  useEffect(() => {
    const savedTheme = localStorage.getItem("theme") as Theme;
    const savedSize = localStorage.getItem("text") as Size;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    if (THEMES.includes(savedTheme)) setTheme(savedTheme);
    if (SIZES.includes(savedSize)) setSize(savedSize);
    if (localStorage.getItem("help") === "off") setHelp("off");
  }, []);

  useEffect(() => {
    if (theme !== "system") return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system", size);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme, size]);

  function choose(nextTheme: Theme, nextSize: Size) {
    localStorage.setItem("theme", nextTheme);
    localStorage.setItem("text", nextSize);
    apply(nextTheme, nextSize);
    setTheme(nextTheme);
    setSize(nextSize);
  }

  function chooseHelp(next: Help) {
    localStorage.setItem("help", next);
    document.documentElement.dataset.help = next;
    setHelp(next);
  }

  return (
    <>
      <Button variant="outline" className="flex-1" popoverTarget="display-menu">
        <ALargeSmall strokeWidth={1.75} aria-hidden />
        {t("title")}
      </Button>
      <div
        id="display-menu"
        popover="auto"
        aria-label={t("title")}
        className="fixed inset-auto bottom-4 left-4 m-0 w-[min(20rem,calc(100vw-2rem))] rounded-xl bg-popover p-4 text-popover-foreground shadow-xl ring-1 ring-border"
      >
        <div className="grid gap-4 text-sm">
          <Choices legend={t("text")} name="text" value={size} options={SIZES.map((v) => ({ value: v, label: t(`sizes.${v}`) }))} onChange={(v) => choose(theme, v)} />
          <Choices legend={t("theme")} name="theme" value={theme} options={THEMES.map((v) => ({ value: v, label: t(`themes.${v}`) }))} onChange={(v) => choose(v, size)} />
          <Choices legend={t("help")} name="help" value={help} options={HELP.map((v) => ({ value: v, label: t(`helpOptions.${v}`) }))} onChange={chooseHelp} />
          <div className="grid gap-1.5">
            <p className="font-medium">{common("language")}</p>
            <LocaleSelect className="w-full" />
          </div>
        </div>
      </div>
    </>
  );
}

function Choices<T extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 font-medium">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className="grid min-h-9 cursor-pointer place-items-center rounded-md px-1 text-center text-xs leading-tight has-checked:bg-primary has-checked:font-medium has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <input type="radio" name={name} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
