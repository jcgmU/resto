export function toRestaurantDateKey(input: Date | string, timeZone: string): string | null {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

export function isSameRestaurantDay(
  isoDateString: string,
  now: Date,
  timeZone: string
): boolean {
  try {
    const targetDay = toRestaurantDateKey(isoDateString, timeZone);
    if (!targetDay) return false;
    const today = toRestaurantDateKey(now, timeZone);
    return today !== null && targetDay === today;
  } catch {
    return false;
  }
}
