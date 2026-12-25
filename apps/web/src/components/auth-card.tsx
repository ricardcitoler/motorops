import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocaleSelect } from "@/i18n/client";

/** Card of the screens without a session: sign in, recover and reset the password. */
export function AuthCard({ description, children }: { description: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl font-medium">
            <span aria-hidden className="grid size-7 place-items-center rounded-md bg-foreground font-mono text-sm text-background">
              M
            </span>
            MotorOps
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          {children}
          <LocaleSelect className="mt-6 w-full" />
        </CardContent>
      </Card>
    </main>
  );
}
