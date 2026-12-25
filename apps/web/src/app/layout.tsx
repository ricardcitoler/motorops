import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { Suspense } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { I18nClient } from "@/i18n/client";
import { pickMessages, PUBLIC_MESSAGES } from "@/i18n/client-messages";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Toaster } from "@/components/toaster";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MotorOps",
  description: "ERP for garages and workshops",
};

/** Before painting: stored theme (or the system's), text size and whether help is shown, so that nothing flickers. DisplayMenu replicates it. */
const themeScript = `try{var t=localStorage.getItem("theme"),d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light";document.documentElement.dataset.text=localStorage.getItem("text")||"normal";document.documentElement.dataset.help=localStorage.getItem("help")||"on"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Suspense>
          <Texts>
            <I18nClient />
            <NuqsAdapter>{children}</NuqsAdapter>
          </Texts>
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}

/** Only the texts used outside the application; `(app)/layout.tsx` adds the rest. */
async function Texts({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider messages={pickMessages(await getMessages(), PUBLIC_MESSAGES)}>{children}</NextIntlClientProvider>;
}
