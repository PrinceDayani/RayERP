import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { Rfq, VendorQuote } from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, vendorLabel } from "./format";

const LOWEST = "bg-green-500/10 text-green-800 dark:text-green-300";

/**
 * Quotes side by side: one column per vendor who quoted. The lowest landed rate (rate plus GST)
 * on each line is highlighted, and among vendors who quoted every line, the lowest landed total.
 */
export function ComparisonTable({ rfq, onRemoveQuote }: { rfq: Rfq; onRemoveQuote?: (quote: VendorQuote) => void }) {
  const quotes = rfq.quotes;
  if (!quotes.length) return <p className="py-6 text-center text-sm text-muted-foreground">No quotes recorded yet.</p>;

  const cellFor = (lineId: string, vendorId: string) =>
    rfq.comparison.lines.find(l => l.lineId === lineId)?.cells.find(c => c.vendorId === vendorId);
  const totalsFor = (vendorId: string) => rfq.comparison.vendors.find(v => v.vendorId === vendorId);

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-[200px]">Item</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            {quotes.map(quote => (
              <TableHead key={quote._id} className="min-w-[170px] text-right">
                <div className="flex items-center justify-end gap-1">
                  <span className="truncate" title={vendorLabel(quote.vendor)}>{quote.vendor.company || quote.vendor.name}</span>
                  {onRemoveQuote && (
                    <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Remove quote" title="Remove quote" onClick={() => onRemoveQuote(quote)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rfq.lines.map(line => (
            <TableRow key={line._id}>
              <TableCell>
                <div className="font-medium">{line.item.code}</div>
                <div className="text-xs text-muted-foreground">{line.item.name}</div>
              </TableCell>
              <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.quantity)} {line.item.unit}</TableCell>
              {quotes.map(quote => {
                const cell = cellFor(line._id, quote.vendor._id);
                return (
                  <TableCell key={quote._id} className={cn("text-right tabular-nums", cell?.lowest && LOWEST)}>
                    {cell ? (
                      <>
                        <div className="font-medium">{formatRate(cell.landedRate)}</div>
                        <div className="text-xs text-muted-foreground">{formatRate(cell.rate)} + {cell.gstRate}%</div>
                        <div className="text-xs">{formatINR(cell.landedAmount)}</div>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Not quoted</span>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2} className="font-medium">Total before GST</TableCell>
            {quotes.map(quote => (
              <TableCell key={quote._id} className="text-right tabular-nums">{formatINR(totalsFor(quote.vendor._id)?.basicTotal)}</TableCell>
            ))}
          </TableRow>
          <TableRow>
            <TableCell colSpan={2} className="font-medium">Landed total</TableCell>
            {quotes.map(quote => {
              const totals = totalsFor(quote.vendor._id);
              return (
                <TableCell key={quote._id} className={cn("text-right font-semibold tabular-nums", totals?.lowest && LOWEST)}>
                  {formatINR(totals?.landedTotal)}
                  {totals && !totals.complete && <div className="text-xs font-normal text-muted-foreground">{totals.quotedLines} of {rfq.lines.length} lines</div>}
                </TableCell>
              );
            })}
          </TableRow>
          <TableRow>
            <TableCell colSpan={2} className="font-medium">Terms</TableCell>
            {quotes.map(quote => (
              <TableCell key={quote._id} className="text-right text-xs font-normal">
                {quote.deliveryDays !== undefined && quote.deliveryDays !== null && <div>Delivery in {quote.deliveryDays} days</div>}
                {quote.paymentTerms && <div>{quote.paymentTerms}</div>}
                {quote.validUntil && <div>Valid till {formatDate(quote.validUntil)}</div>}
                {quote.remarks && <div className="text-muted-foreground">{quote.remarks}</div>}
                <div className="text-muted-foreground">Recorded {formatDate(quote.recordedAt)}{quote.recordedBy ? ` by ${quote.recordedBy.name}` : ""}</div>
              </TableCell>
            ))}
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
