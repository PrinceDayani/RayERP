import { formatINR } from "./format";

export type TotalsRow = [label: string, amount: number, strong?: boolean];

/** A label / amount summary, deductions shown negative, with strong rows for subtotals. */
export function TotalsTable({ rows }: { rows: TotalsRow[] }) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map(([label, amount, strong], index) => (
          <tr key={`${label}-${index}`} className={strong ? "border-t font-semibold" : ""}>
            <td className="py-1 pr-3">{label}</td>
            <td className={`py-1 text-right tabular-nums ${amount < 0 ? "text-rose-700 dark:text-rose-400" : ""}`}>{formatINR(amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
