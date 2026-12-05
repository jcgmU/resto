import {
  dayRangeInTimeZone,
  salesSummary,
  salesSummaryFromAggregate,
} from '../../src/domain/salesSummary';
import { ValidationError } from '../../src/domain/errors';
import { GetTodaySales } from '../../src/application/GetTodaySales';
import { SalesReportPort } from '../../src/application/ports/SalesReportPort';

describe('salesSummary y GetTodaySales', () => {
  describe('Test A: dinero en centavos BigInt sin punto flotante', () => {
    it('suma 0.10 + 0.20 exactamente y calcula el promedio', () => {
      expect(salesSummary([{ amount: '0.10' }, { amount: '0.20' }])).toEqual({
        total: '0.30',
        tickets: 2,
        averageTicket: '0.15',
      });
      expect(salesSummaryFromAggregate('0.30', 2)).toEqual({
        total: '0.30',
        tickets: 2,
        averageTicket: '0.15',
      });
      expect(salesSummaryFromAggregate('0.3', 2)).toEqual({
        total: '0.30',
        tickets: 2,
        averageTicket: '0.15',
      });
    });

    it('redondea 10.00 / 3 tickets a 3.33', () => {
      expect(salesSummaryFromAggregate('10.00', 3)).toEqual({
        total: '10.00',
        tickets: 3,
        averageTicket: '3.33',
      });
    });

    it('aplica redondeo half-up para 0.05 / 2 tickets -> 0.03', () => {
      expect(salesSummaryFromAggregate('0.05', 2)).toEqual({
        total: '0.05',
        tickets: 2,
        averageTicket: '0.03',
      });
    });

    it('devuelve 0.00 para 0 / 0 tickets y lista vacía', () => {
      expect(salesSummaryFromAggregate('0', 0)).toEqual({
        total: '0.00',
        tickets: 0,
        averageTicket: '0.00',
      });
      expect(salesSummary([])).toEqual({
        total: '0.00',
        tickets: 0,
        averageTicket: '0.00',
      });
    });

    it('soporta montos máximos Decimal(10, 2) como 99999999.99 / 1 ticket', () => {
      expect(salesSummaryFromAggregate('99999999.99', 1)).toEqual({
        total: '99999999.99',
        tickets: 1,
        averageTicket: '99999999.99',
      });
    });

    it.each(['abc', '1.234', '-5.00', '', '   ', '1.', '.50', '1e2'])(
      'rechaza string decimal malformado %p con ValidationError',
      (malformed) => {
        expect(() => salesSummaryFromAggregate(malformed, 1)).toThrow(ValidationError);
        expect(() => salesSummary([{ amount: malformed }])).toThrow(ValidationError);
      }
    );

    it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
      'rechaza cantidad de tickets inválida %p con ValidationError',
      (invalidTickets) => {
        expect(() => salesSummaryFromAggregate('10.00', invalidTickets)).toThrow(ValidationError);
      }
    );
  });

  describe('Test B: rango civil del día en Bogotá y GetTodaySales', () => {
    it('calcula el día civil de Bogotá antes de medianoche local (23:30 Dec 4 = 2026-12-05T04:30:00Z)', () => {
      const now = new Date('2026-12-05T04:30:00Z');
      const { from, to } = dayRangeInTimeZone('America/Bogota', now);

      expect(from.toISOString()).toBe('2026-12-04T05:00:00.000Z');
      expect(to.toISOString()).toBe('2026-12-05T05:00:00.000Z');
    });

    it('calcula el día civil de Bogotá después de medianoche local (00:30 Dec 5 = 2026-12-05T05:30:00Z)', () => {
      const now = new Date('2026-12-05T05:30:00Z');
      const { from, to } = dayRangeInTimeZone('America/Bogota', now);

      expect(from.toISOString()).toBe('2026-12-05T05:00:00.000Z');
      expect(to.toISOString()).toBe('2026-12-06T05:00:00.000Z');
    });

    it('respeta días de 23 y 25 horas en cambios DST', () => {
      const spring = dayRangeInTimeZone('America/New_York', new Date('2026-03-08T12:00:00Z'));
      expect(spring.from.toISOString()).toBe('2026-03-08T05:00:00.000Z');
      expect(spring.to.toISOString()).toBe('2026-03-09T04:00:00.000Z');

      const fall = dayRangeInTimeZone('America/New_York', new Date('2026-11-01T12:00:00Z'));
      expect(fall.from.toISOString()).toBe('2026-11-01T04:00:00.000Z');
      expect(fall.to.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    });

    it('rechaza zonas horarias inválidas con ValidationError', () => {
      expect(() => dayRangeInTimeZone('No/Existe', new Date('2026-12-05T12:00:00Z'))).toThrow(
        ValidationError
      );
      expect(() => dayRangeInTimeZone('', new Date('2026-12-05T12:00:00Z'))).toThrow(
        ValidationError
      );
      expect(() => dayRangeInTimeZone('+05:30', new Date('2026-12-05T12:00:00Z'))).toThrow(
        ValidationError
      );
    });

    it('GetTodaySales pasa el rango exacto [from, to) de Bogotá al puerto y resume en centavos', async () => {
      const sumPaymentsBetween = jest.fn<
        ReturnType<SalesReportPort['sumPaymentsBetween']>,
        Parameters<SalesReportPort['sumPaymentsBetween']>
      >(async () => ({ total: '0.30', tickets: 2 }));
      const port: SalesReportPort = { sumPaymentsBetween };
      const useCase = new GetTodaySales(port, 'America/Bogota');

      const beforeMidnightLocal = new Date('2026-12-05T04:30:00Z');
      const result1 = await useCase.execute('tenant-1', beforeMidnightLocal);
      expect(sumPaymentsBetween).toHaveBeenNthCalledWith(
        1,
        'tenant-1',
        new Date('2026-12-04T05:00:00.000Z'),
        new Date('2026-12-05T05:00:00.000Z')
      );
      expect(result1).toEqual({ total: '0.30', tickets: 2, averageTicket: '0.15' });

      const afterMidnightLocal = new Date('2026-12-05T05:30:00Z');
      const result2 = await useCase.execute('tenant-1', afterMidnightLocal);
      expect(sumPaymentsBetween).toHaveBeenNthCalledWith(
        2,
        'tenant-1',
        new Date('2026-12-05T05:00:00.000Z'),
        new Date('2026-12-06T05:00:00.000Z')
      );
      expect(result2).toEqual({ total: '0.30', tickets: 2, averageTicket: '0.15' });
    });
  });
});
