// Dates: instants in UTC, shown in the workshop's zone.

/** Wall time "YYYY-MM-DDTHH:mm" in `timeZone` → ISO instant in UTC. It respects clock changes. */
export function zonedToUtc(local: string, timeZone: string): string {
  const wall = Date.parse(`${local}Z`);
  if (Number.isNaN(wall)) throw new RangeError(`Invalid date: ${local}`);
  const offset = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
        .formatToParts(t)
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
  };
  const guess = wall - offset(wall);
  return new Date(wall - offset(guess)).toISOString();
}

/** "YYYY-MM-DD" date of an instant in the workshop's zone. */
export const dateInZone = (instant: Date | string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(instant));
