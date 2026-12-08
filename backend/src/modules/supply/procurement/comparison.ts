import { landedRate, round2 } from '../shared/gst';

/** Quote comparison for an RFQ. Pure: works on plain ids and numbers. */

export interface ComparisonLineInput {
  lineId: string;
  quantity: number;
}

export interface ComparisonQuoteInput {
  vendorId: string;
  lines: { lineId: string; rate: number; gstRate: number }[];
}

export interface ComparisonCell {
  vendorId: string;
  rate: number;
  gstRate: number;
  landedRate: number;
  amount: number;
  landedAmount: number;
  lowest: boolean;
}

export interface ComparisonResult {
  lines: { lineId: string; cells: ComparisonCell[]; lowestVendorId?: string }[];
  vendors: { vendorId: string; basicTotal: number; landedTotal: number; quotedLines: number; complete: boolean; lowest: boolean }[];
  lowestCompleteVendorId?: string;
}

const EPSILON = 0.005;

/**
 * Landed rate = rate including GST. Each line flags its lowest landed rate (ties all flagged);
 * among vendors who quoted every line, the lowest landed total is flagged too.
 */
export const compareQuotes = (lines: ComparisonLineInput[], quotes: ComparisonQuoteInput[]): ComparisonResult => {
  const totals = new Map(quotes.map(q => [q.vendorId, { basicTotal: 0, landedTotal: 0, quotedLines: 0 }]));

  const lineResults = lines.map(line => {
    const cells: ComparisonCell[] = [];
    for (const quote of quotes) {
      const quoted = quote.lines.find(l => l.lineId === line.lineId);
      if (!quoted) continue;
      const landed = landedRate(quoted.rate, quoted.gstRate);
      const cell: ComparisonCell = {
        vendorId: quote.vendorId,
        rate: quoted.rate,
        gstRate: quoted.gstRate,
        landedRate: landed,
        amount: round2(quoted.rate * line.quantity),
        landedAmount: round2(landed * line.quantity),
        lowest: false
      };
      cells.push(cell);
      const total = totals.get(quote.vendorId)!;
      total.basicTotal = round2(total.basicTotal + cell.amount);
      total.landedTotal = round2(total.landedTotal + cell.landedAmount);
      total.quotedLines += 1;
    }
    const min = cells.length ? Math.min(...cells.map(c => c.landedRate)) : undefined;
    cells.forEach(c => { c.lowest = min !== undefined && c.landedRate - min < EPSILON; });
    return { lineId: line.lineId, cells, lowestVendorId: cells.find(c => c.lowest)?.vendorId };
  });

  const vendors = quotes.map(q => {
    const total = totals.get(q.vendorId)!;
    return { vendorId: q.vendorId, ...total, complete: total.quotedLines === lines.length && lines.length > 0, lowest: false };
  });
  const complete = vendors.filter(v => v.complete);
  if (complete.length) {
    const min = Math.min(...complete.map(v => v.landedTotal));
    complete.forEach(v => { v.lowest = v.landedTotal - min < EPSILON; });
  }

  return { lines: lineResults, vendors, lowestCompleteVendorId: vendors.find(v => v.lowest)?.vendorId };
};
