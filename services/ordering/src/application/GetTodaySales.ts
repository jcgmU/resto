import {
  dayRangeInTimeZone,
  salesSummaryFromAggregate,
  SalesSummary,
} from '../domain/salesSummary';
import { SalesReportPort } from './ports/SalesReportPort';

export class GetTodaySales {
  constructor(
    private readonly payments: SalesReportPort,
    private readonly timeZone: string = 'America/Bogota'
  ) {}

  async execute(tenantId: string, now: Date = new Date()): Promise<SalesSummary> {
    const { from, to } = dayRangeInTimeZone(this.timeZone, now);
    const { total, tickets } = await this.payments.sumPaymentsBetween(tenantId, from, to);
    return salesSummaryFromAggregate(total, tickets);
  }
}
