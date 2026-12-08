import { escapeHtml } from "@/lib/escapeHtml";
import type { Measurement, RABill, RABillTotals, SubBill } from "@/lib/api/contractsAPI";
import { formatDate, formatINR, formatQty, refName, stateLabel } from "./format";

const STYLE = `
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; color: #111; padding: 24px; font-size: 11px; }
h1 { font-size: 16px; margin: 0 0 4px; }
h2 { font-size: 13px; margin: 18px 0 6px; border-bottom: 1px solid #999; padding-bottom: 2px; }
.meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 16px; margin: 8px 0 12px; }
.meta span { color: #555; }
table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
th, td { border: 1px solid #bbb; padding: 3px 5px; vertical-align: top; }
th { background: #f1f1f1; font-weight: 600; text-align: left; }
td.n, th.n { text-align: right; white-space: nowrap; }
tr.total td { font-weight: 700; background: #fafafa; }
.summary { width: 55%; margin-left: auto; }
.page-break { page-break-before: always; }
.sign { display: flex; justify-content: space-between; margin-top: 40px; }
.sign div { width: 30%; border-top: 1px solid #555; padding-top: 4px; text-align: center; }
@media print { body { padding: 0; } @page { margin: 12mm; size: A4; } }
`;

const money = (value?: number) => escapeHtml(formatINR(value));
const qty = (value?: number) => escapeHtml(formatQty(value));

/**
 * Opens the printable page in a new tab from a same-origin blob. Every value placed in `body`
 * is escaped by the callers. False when the browser blocked the tab.
 */
const openPrint = (title: string, body: string) => {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>${body}<script>window.onload = () => setTimeout(() => window.print(), 250);</script></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const win = window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  if (!win) return false;
  win.opener = null;
  return true;
};

/** Measurement detail behind a bill, grouped by item. */
const annexureHtml = (rows: Measurement[], keyOf: (m: Measurement) => string, titleOf: (m: Measurement) => string) => {
  if (!rows.length) return "<p>No measurement entries.</p>";
  const groups = new Map<string, Measurement[]>();
  rows.forEach(row => groups.set(keyOf(row), [...(groups.get(keyOf(row)) || []), row]));
  return Array.from(groups.values()).map(entries => {
    const total = entries.reduce((sum, e) => sum + e.quantity, 0);
    const body = entries.map(e => {
      const dims = e.dimensions.map(d => `<tr>
          <td></td><td></td><td>${escapeHtml(d.description || "")}${d.deduct ? " (deduct)" : ""}</td>
          <td class="n">${escapeHtml(d.nos ?? "")}</td><td class="n">${escapeHtml(d.length ?? "")}</td>
          <td class="n">${escapeHtml(d.breadth ?? "")}</td><td class="n">${escapeHtml(d.depth ?? "")}</td>
          <td class="n">${d.deduct ? "-" : ""}${qty(d.quantity)}</td></tr>`).join("");
      const people = refName(e.measuredBy)
        ? `<br><span>Measured: ${escapeHtml(refName(e.measuredBy))}; checked: ${escapeHtml(refName(e.checkedBy) || "—")}</span>`
        : "";
      return `<tr>
        <td>${escapeHtml(e.mbNumber)}</td><td>${escapeHtml(formatDate(e.date))}</td>
        <td>${escapeHtml([e.location, e.description].filter(Boolean).join(" — "))}${people}</td>
        <td colspan="4"></td><td class="n"><b>${qty(e.quantity)}</b></td></tr>${dims}`;
    }).join("");
    return `<h2>${escapeHtml(titleOf(entries[0]))}</h2>
      <table><thead><tr><th>MB no.</th><th>Date</th><th>Location / description</th><th class="n">Nos</th><th class="n">L</th><th class="n">B</th><th class="n">D/H</th><th class="n">Quantity (${escapeHtml(entries[0].unit)})</th></tr></thead>
      <tbody>${body}<tr class="total"><td colspan="7">Total</td><td class="n">${qty(total)}</td></tr></tbody></table>`;
  }).join("");
};

const summaryTable = (rows: [string, number, boolean?][]) =>
  `<table class="summary"><tbody>${rows
    .map(([label, value, strong]) => `<tr${strong ? ' class="total"' : ""}><td>${escapeHtml(label)}</td><td class="n">${money(value)}</td></tr>`)
    .join("")}</tbody></table>`;

const gstRows = (type: "INTRA" | "INTER", rate: number, t: { cgst: number; sgst: number; igst: number }): [string, number][] =>
  type === "INTRA" ? [[`CGST @ ${rate / 2}%`, t.cgst], [`SGST @ ${rate / 2}%`, t.sgst]] : [[`IGST @ ${rate}%`, t.igst]];

const raSummary = (t: RABillTotals, bill: RABill) => {
  const d = bill.deductions;
  return summaryTable([
    ["Gross value of work this bill", t.gross, true],
    ...gstRows(bill.gst.type, bill.gst.rate, t),
    ["Total including GST", t.gross + t.gstTotal, true],
    [`Less: retention @ ${d.retentionPercent}%`, -t.retention],
    ["Less: mobilisation advance recovery", -t.advanceRecovery],
    [`Less: TDS @ ${d.tdsPercent}%`, -t.tds],
    [`Less: labour welfare cess @ ${d.labourCessPercent}%`, -t.labourCess],
    [`Less: security deposit @ ${d.securityDepositPercent}%`, -t.securityDeposit],
    ...d.others.map(o => [`Less: ${o.description}`, -o.amount] as [string, number]),
    ["Net amount receivable", t.netReceivable, true],
  ]);
};

/** Opens a printable client RA bill: abstract, deductions, and the measurement annexure. */
export const printRaBill = (bill: RABill, annexure: Measurement[], projectName: string) => {
  const certified = !!bill.certified;
  const lines = bill.lines.map(l => `<tr>
    <td>${escapeHtml(l.itemCode)}</td><td>${escapeHtml(l.description)}</td><td>${escapeHtml(l.unit)}</td>
    <td class="n">${money(l.rate)}</td>
    <td class="n">${qty(l.previousQty)}</td><td class="n">${qty(l.thisQty)}</td><td class="n">${qty(l.cumulativeQty)}</td>
    <td class="n">${money(l.previousAmount)}</td><td class="n">${money(l.thisAmount)}</td><td class="n">${money(l.cumulativeAmount)}</td>
    ${certified ? `<td class="n">${qty(l.certifiedQty)}</td><td class="n">${money(l.certifiedAmount)}</td>` : ""}
  </tr>`).join("");
  const sum = (pick: (l: RABill["lines"][number]) => number) => bill.lines.reduce((s, l) => s + (pick(l) || 0), 0);

  const body = `
    <h1>Running Account Bill ${escapeHtml(bill.raNumber)}${bill.billNumber ? ` — ${escapeHtml(bill.billNumber)}` : ""}</h1>
    <div class="meta">
      <div><span>Project:</span> ${escapeHtml(projectName)}</div>
      <div><span>Bill date:</span> ${escapeHtml(formatDate(bill.billDate))}</div>
      <div><span>Status:</span> ${escapeHtml(bill.status)}</div>
      <div><span>Period:</span> ${escapeHtml(formatDate(bill.periodFrom))} to ${escapeHtml(formatDate(bill.periodTo))}</div>
      <div><span>Client GSTIN:</span> ${escapeHtml(bill.gst.clientGstin || "—")}</div>
      <div><span>Place of supply:</span> ${escapeHtml(stateLabel(bill.gst.clientStateCode) || "—")}</div>
      ${certified ? `<div><span>Certified on:</span> ${escapeHtml(formatDate(bill.certifiedDate))}</div><div><span>Certificate ref.:</span> ${escapeHtml(bill.certificateReference || "—")}</div>` : ""}
    </div>
    <h2>Abstract of work done</h2>
    <table>
      <thead>
        <tr><th rowspan="2">Item</th><th rowspan="2">Description</th><th rowspan="2">Unit</th><th rowspan="2" class="n">Rate</th>
          <th colspan="3" class="n">Quantity</th><th colspan="3" class="n">Amount</th>${certified ? '<th colspan="2" class="n">Certified</th>' : ""}</tr>
        <tr><th class="n">Up to previous</th><th class="n">This bill</th><th class="n">Cumulative</th>
          <th class="n">Up to previous</th><th class="n">This bill</th><th class="n">Cumulative</th>${certified ? '<th class="n">Qty</th><th class="n">Amount</th>' : ""}</tr>
      </thead>
      <tbody>${lines}
        <tr class="total"><td colspan="7">Total</td><td class="n">${money(sum(l => l.previousAmount))}</td><td class="n">${money(sum(l => l.thisAmount))}</td><td class="n">${money(sum(l => l.cumulativeAmount))}</td>${certified ? `<td></td><td class="n">${money(sum(l => l.certifiedAmount || 0))}</td>` : ""}</tr>
      </tbody>
    </table>
    <h2>${certified ? "Certified amount" : "Amount claimed"}</h2>
    ${raSummary(bill.certified ?? bill.claimed, bill)}
    ${certified ? `<h2>As claimed</h2>${raSummary(bill.claimed, bill)}` : ""}
    <div class="sign"><div>Prepared by</div><div>Checked by</div><div>Certified by (client)</div></div>
    <div class="page-break"></div>
    <h1>Annexure: measurement details — ${escapeHtml(bill.raNumber)}</h1>
    ${annexureHtml(annexure, m => String(m.boqItemId), m => `${m.itemCode || ""} — ${m.itemDescription}`)}
  `;
  return openPrint(`${bill.raNumber} ${projectName}`, body);
};

/** Opens a printable subcontractor RA bill: abstract, deductions, and the measurement annexure. */
export const printSubBill = (bill: SubBill, annexure: Measurement[], projectName: string) => {
  const t = bill.totals;
  const d = bill.deductions;
  const wo = typeof bill.workOrder === "object" ? bill.workOrder : null;
  const name = bill.billNumber || `No. ${bill.sequence}`;
  const lines = bill.lines.map(l => `<tr>
    <td>${escapeHtml(l.description)}</td><td>${escapeHtml(l.unit)}</td><td class="n">${money(l.rate)}</td><td class="n">${qty(l.contractQty)}</td>
    <td class="n">${qty(l.previousQty)}</td><td class="n">${qty(l.thisQty)}</td><td class="n">${qty(l.cumulativeQty)}</td>
    <td class="n">${money(l.previousAmount)}</td><td class="n">${money(l.thisAmount)}</td><td class="n">${money(l.cumulativeAmount)}</td>
  </tr>`).join("");
  const summary = summaryTable([
    ["Gross value of work this bill", t.gross, true],
    ...(bill.gst.registered ? gstRows(bill.gst.type, bill.gst.rate, t) : []),
    [`Less: retention @ ${d.retentionPercent}%`, -t.retention],
    [`Less: TDS u/s 194C @ ${d.tdsPercent}%`, -t.tds],
    [`Less: material issued${d.materialRecoveryNote ? ` (${d.materialRecoveryNote})` : ""}`, -t.materialRecovery],
    ["Less: advance recovery", -t.advanceRecovery],
    ...d.penalties.map(p => [`Less: penalty — ${p.description}`, -p.amount] as [string, number]),
    ...d.others.map(o => [`Less: ${o.description}`, -o.amount] as [string, number]),
    ["Net amount payable", t.netPayable, true],
  ]);
  const body = `
    <h1>Subcontractor RA Bill ${escapeHtml(name)}</h1>
    <div class="meta">
      <div><span>Project:</span> ${escapeHtml(projectName)}</div>
      <div><span>Subcontractor:</span> ${escapeHtml(bill.subcontractorName)}</div>
      <div><span>Work order:</span> ${escapeHtml(wo ? `${wo.woNumber} — ${wo.title}` : "")}</div>
      <div><span>Running bill no.:</span> ${escapeHtml(bill.sequence)}</div>
      <div><span>Period:</span> ${escapeHtml(formatDate(bill.periodFrom))} to ${escapeHtml(formatDate(bill.periodTo))}</div>
      <div><span>Bill date:</span> ${escapeHtml(formatDate(bill.billDate))}</div>
      <div><span>Their invoice:</span> ${escapeHtml(bill.subcontractorInvoiceNumber || "—")} ${bill.subcontractorInvoiceDate ? escapeHtml(formatDate(bill.subcontractorInvoiceDate)) : ""}</div>
      <div><span>GSTIN:</span> ${escapeHtml(bill.gst.registered ? bill.gst.subcontractorGstin || "—" : "Unregistered")}</div>
      <div><span>Status:</span> ${escapeHtml(bill.status)}</div>
    </div>
    <h2>Abstract of work done</h2>
    <table>
      <thead>
        <tr><th rowspan="2">Description</th><th rowspan="2">Unit</th><th rowspan="2" class="n">Rate</th><th rowspan="2" class="n">WO qty</th>
          <th colspan="3" class="n">Quantity</th><th colspan="3" class="n">Amount</th></tr>
        <tr><th class="n">Up to previous</th><th class="n">This bill</th><th class="n">Cumulative</th>
          <th class="n">Up to previous</th><th class="n">This bill</th><th class="n">Cumulative</th></tr>
      </thead>
      <tbody>${lines}</tbody>
    </table>
    <h2>Amount payable</h2>
    ${summary}
    <div class="sign"><div>Site engineer</div><div>Project manager</div><div>Accounts</div></div>
    <div class="page-break"></div>
    <h1>Annexure: measurement details — ${escapeHtml(name)}</h1>
    ${annexureHtml(annexure, m => String(m.woItemId), m => m.itemDescription)}
  `;
  return openPrint(`${name} ${projectName}`, body);
};
