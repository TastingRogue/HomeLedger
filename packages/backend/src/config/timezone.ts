/** One zone for cron schedules and server-local calendar calculations. */
export function getTimezone(): string {
  const zone = process.env['TZ']?.trim() || 'America/Mexico_City';
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    throw new Error(`Invalid TZ: ${zone}. Use an IANA time zone such as Europe/London.`);
  }
}

export function configureTimezone(): void {
  process.env['TZ'] = getTimezone();
}
