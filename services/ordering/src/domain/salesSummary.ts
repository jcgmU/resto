import { ValidationError } from './errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const DECIMAL_MONEY_RE = /^(\d+)(?:\.(\d{1,2}))?$/;

export interface SalesPayment {
  amount: string;
}

export interface SalesSummary {
  total: string;
  tickets: number;
  averageTicket: string;
}

function parseDecimalToCents(amount: string): bigint {
  if (typeof amount !== 'string') {
    throw new ValidationError('Monto decimal inválido');
  }

  const match = DECIMAL_MONEY_RE.exec(amount);
  if (!match) {
    throw new ValidationError('Monto decimal inválido');
  }

  const whole = match[1];
  const frac = (match[2] ?? '').padEnd(2, '0');
  return BigInt(whole) * 100n + BigInt(frac);
}

function formatCents(cents: bigint): string {
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${frac}`;
}

function summarizeCents(totalCents: bigint, tickets: number): SalesSummary {
  if (typeof tickets !== 'number' || !Number.isInteger(tickets) || tickets < 0) {
    throw new ValidationError('Cantidad de tickets inválida');
  }

  const averageCents =
    tickets === 0 ? 0n : (2n * totalCents + BigInt(tickets)) / (2n * BigInt(tickets));

  return {
    total: formatCents(totalCents),
    tickets,
    averageTicket: formatCents(averageCents),
  };
}

/**
 * Summarizes an array of decimal payment strings in exact BigInt cents.
 */
export function salesSummary(payments: readonly SalesPayment[]): SalesSummary {
  let totalCents = 0n;
  for (const payment of payments) {
    totalCents += parseDecimalToCents(payment.amount);
  }
  return summarizeCents(totalCents, payments.length);
}

/**
 * Summarizes an aggregated decimal total string and ticket count using BigInt cents
 * and half-up rounding for averageTicket.
 */
export function salesSummaryFromAggregate(total: string, tickets: number): SalesSummary {
  return summarizeCents(parseDecimalToCents(total), tickets);
}

/**
 * Computes the half-open UTC interval [from, to) for the civil calendar day of `now`
 * in `timeZone`, handling DST transitions safely.
 */
export function dayRangeInTimeZone(
  timeZone: string,
  now: Date = new Date()
): { from: Date; to: Date } {
  let formatter: Intl.DateTimeFormat;
  try {
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(timeZone) || !Number.isFinite(now.getTime())) {
      throw new RangeError();
    }
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    throw new ValidationError('Zona horaria inválida');
  }

  const localDay = (time: number): number => {
    const parts = formatter.formatToParts(new Date(time));
    const numberOf = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((part) => part.type === type)?.value);
    return Date.UTC(numberOf('year'), numberOf('month') - 1, numberOf('day'));
  };

  const today = localDay(now.getTime());
  // Se buscan límites civiles en vez de añadir 24 horas: DST puede producir días de 23 o 25 horas.
  const boundary = (targetDay: number): Date => {
    let low = targetDay - 2 * DAY_MS;
    let high = targetDay + 2 * DAY_MS;
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (localDay(middle) < targetDay) low = middle + 1;
      else high = middle;
    }
    return new Date(low);
  };

  return { from: boundary(today), to: boundary(today + DAY_MS) };
}
