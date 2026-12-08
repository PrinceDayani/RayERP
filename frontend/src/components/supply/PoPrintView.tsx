import type { PurchaseOrderDetail } from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, PO_STATUS_LABELS } from "./format";

/**
 * Only the purchase order prints; the dashboard around it is hidden. Values render as React text
 * nodes, so nothing from the record is ever interpreted as HTML.
 */
export const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  *:has(#po-print) { position: static !important; overflow: visible !important; transform: none !important; height: auto !important; max-height: none !important; }
  #po-print, #po-print * { visibility: visible !important; }
  #po-print { position: absolute; left: 0; top: 0; width: 100%; max-width: none; margin: 0; padding: 0; box-shadow: none; border: none; }
  @page { size: A4; margin: 12mm; }
}`;

const cell = "border border-neutral-400 px-1.5 py-1 align-top";
const num = `${cell} text-right whitespace-nowrap tabular-nums`;

export function PoPrintView({ po }: { po: PurchaseOrderDetail }) {
  const intra = po.taxType === "INTRA";
  const company = po.company;
  const address = [company.address?.line1, company.address?.line2, company.address?.city, company.address?.state, company.address?.postalCode]
    .filter(Boolean).join(", ");
  const unofficial = po.status === "draft" || po.status === "submitted" || po.status === "cancelled";

  return (
    <div id="po-print" className="mx-auto max-w-[210mm] bg-white p-8 text-[12px] leading-snug text-black shadow-sm">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="text-xl font-bold tracking-wide">
            PURCHASE ORDER
            {unofficial && (
              <span className="ml-2 inline-block border border-red-700 px-2 text-sm text-red-700">{PO_STATUS_LABELS[po.status].toUpperCase()}</span>
            )}
          </h1>
          <div className="mt-1.5 text-sm font-bold">{company.legalName || company.name}</div>
          {address && <div className="text-neutral-600">{address}</div>}
          {company.gstin && <div>GSTIN: {company.gstin}</div>}
          {(company.phone || company.email) && <div className="text-neutral-600">{[company.phone, company.email].filter(Boolean).join(" · ")}</div>}
        </div>
        <div className="text-right">
          <div><b>PO No:</b> {po.poNumber}</div>
          <div><b>Date:</b> {formatDate(po.poDate)}</div>
          {po.expectedDelivery && <div><b>Delivery by:</b> {formatDate(po.expectedDelivery)}</div>}
          {po.rfq && <div><b>Against RFQ:</b> {po.rfq.rfqNumber}</div>}
          {po.project && <div><b>Project:</b> {po.project.jobNumber ? `${po.project.jobNumber} ${po.project.name}` : po.project.name}</div>}
        </div>
      </div>

      <div className="mt-4 flex gap-4">
        <div className="flex-1 border border-neutral-400 p-2">
          <div className="text-[10px] uppercase text-neutral-600">Vendor</div>
          <div className="font-bold">{po.vendorName}</div>
          {po.vendorGstin && <div>GSTIN: {po.vendorGstin}</div>}
          <div>State: {po.vendorState} ({po.vendorStateCode})</div>
        </div>
        <div className="flex-1 border border-neutral-400 p-2">
          <div className="text-[10px] uppercase text-neutral-600">Deliver to</div>
          <div className="font-bold">{po.deliveryStore?.name} ({po.deliveryStore?.code})</div>
          {po.deliveryStore?.address && <div className="whitespace-pre-wrap">{po.deliveryStore.address}</div>}
        </div>
      </div>

      <table className="mt-3 w-full border-collapse">
        <thead className="bg-neutral-100 text-[11px]">
          <tr>
            <th className={num}>#</th>
            <th className={`${cell} text-left`}>Item</th>
            <th className={`${cell} text-left`}>HSN</th>
            <th className={num}>Quantity</th>
            <th className={num}>Rate</th>
            <th className={num}>Taxable</th>
            <th className={num}>GST</th>
            {intra ? (<><th className={num}>CGST</th><th className={num}>SGST</th></>) : <th className={num}>IGST</th>}
            <th className={num}>Total</th>
          </tr>
        </thead>
        <tbody>
          {po.lines.map((line, index) => (
            <tr key={line._id}>
              <td className={num}>{index + 1}</td>
              <td className={cell}>
                {line.item?.code}
                <div className="text-neutral-600">{line.description}</div>
              </td>
              <td className={cell}>{line.hsnCode}</td>
              <td className={num}>{formatQty(line.quantity)} {line.unit}</td>
              <td className={num}>{formatRate(line.rate)}</td>
              <td className={num}>{formatINR(line.taxableValue)}</td>
              <td className={num}>{line.gstRate}%</td>
              {intra ? (
                <><td className={num}>{formatINR(line.cgst)}</td><td className={num}>{formatINR(line.sgst)}</td></>
              ) : <td className={num}>{formatINR(line.igst)}</td>}
              <td className={num}>{formatINR(line.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="ml-auto mt-3 w-80">
        <tbody>
          <tr><td className="px-1.5 py-0.5">Taxable value</td><td className="px-1.5 py-0.5 text-right tabular-nums">{formatINR(po.subtotal)}</td></tr>
          {intra ? (
            <>
              <tr><td className="px-1.5 py-0.5">CGST</td><td className="px-1.5 py-0.5 text-right tabular-nums">{formatINR(po.cgstTotal)}</td></tr>
              <tr><td className="px-1.5 py-0.5">SGST</td><td className="px-1.5 py-0.5 text-right tabular-nums">{formatINR(po.sgstTotal)}</td></tr>
            </>
          ) : (
            <tr><td className="px-1.5 py-0.5">IGST</td><td className="px-1.5 py-0.5 text-right tabular-nums">{formatINR(po.igstTotal)}</td></tr>
          )}
          <tr className="border-t border-black text-[13px] font-bold">
            <td className="px-1.5 py-1">Total</td><td className="px-1.5 py-1 text-right tabular-nums">{formatINR(po.grandTotal)}</td>
          </tr>
        </tbody>
      </table>

      {po.paymentTerms && <p className="mt-3"><b>Payment terms:</b> {po.paymentTerms}</p>}
      {po.terms && (
        <div className="mt-2">
          <b>Terms and conditions</b>
          <div className="whitespace-pre-wrap">{po.terms}</div>
        </div>
      )}

      <div className="mt-14 flex justify-between">
        <div className="w-56 border-t border-black pt-1 text-center">
          Prepared by{po.createdBy && <div>{po.createdBy.name}</div>}
        </div>
        <div className="w-56 border-t border-black pt-1 text-center">
          Authorised signatory{po.approvedBy && <div>{po.approvedBy.name}</div>}
        </div>
      </div>
    </div>
  );
}
