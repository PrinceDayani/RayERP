"use client";

import { useState } from "react";
import { TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState, LoadingRows, Panel, StatRow, StatTile, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, type ProjectProgress } from "@/lib/api/contractsAPI";
import { formatINR, formatPercent, formatQty } from "./format";
import { useLoad } from "./useContracts";

const EMPTY: ProjectProgress = { boq: null, items: [], totals: null, costToDate: 0 };

/**
 * Quantity-based progress and earned value of a project from its active BOQ: per item planned,
 * executed (verified measurements) and billed; in total EV, billed, certified, cost to date and CPI.
 */
export function ProgressEVPanel({ projectId }: { projectId: string }) {
  const { data } = useLoad(() => contractsAPI.progress(projectId), projectId, "Could not load progress", EMPTY);
  const [showAll, setShowAll] = useState(false);

  if (!data) return <Panel title="Progress & earned value"><LoadingRows rows={3} /></Panel>;
  if (!data.boq || !data.totals) {
    return (
      <Panel title="Progress & earned value">
        <EmptyState icon={<TrendingUp className="h-10 w-10" />} title="No active BOQ"
          description="Activate an approved BOQ to track executed quantities and earned value." />
      </Panel>
    );
  }

  const t = data.totals;
  const items = showAll ? data.items : data.items.filter(item => item.executedQty > 0 || item.billedQty > 0);
  const cpiTone = t.cpi === null ? "neutral" : t.cpi >= 1 ? "success" : t.cpi >= 0.9 ? "warning" : "danger";

  return (
    <Panel
      title="Progress & earned value"
      description={`BOQ version ${data.boq.version}. Earned value = executed (verified) quantity × BOQ rate; cost is posted expense on this project.`}
      actions={
        <Button variant="outline" size="sm" onClick={() => setShowAll(v => !v)}>
          {showAll ? "Only items with progress" : "All items"}
        </Button>
      }
      bodyClassName="space-y-4"
    >
      <StatRow>
        <StatTile label="Planned value" value={formatINR(t.plannedValue)} />
        <StatTile label="Earned value" value={formatINR(t.earnedValue)} progress={t.percentComplete} tone="progress" hint={`${formatPercent(t.percentComplete)} complete`} />
        <StatTile label="Billed to date" value={formatINR(t.billedToDate)} hint={`Certified ${formatINR(t.certifiedToDate)}`} />
        <StatTile label="Received" value={formatINR(t.receivedToDate)} />
        <StatTile label="Cost to date" value={formatINR(t.costToDate)} hint={`To complete ${formatINR(t.costToComplete)}`} />
        <StatTile label="CPI" value={t.cpi === null ? "—" : t.cpi.toFixed(2)} tone={cpiTone}
          hint={t.estimateAtCompletion === null ? "No cost posted yet" : `EAC ${formatINR(t.estimateAtCompletion)}`} />
      </StatRow>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No executed or billed quantities yet.</p>
      ) : (
        <DataTable>
          <thead>
            <tr>
              <Th>Item</Th>
              <Th>Unit</Th>
              <Th align="right">Planned qty</Th>
              <Th align="right">Executed qty</Th>
              <Th align="right">% done</Th>
              <Th align="right">Billed qty</Th>
              <Th align="right">Planned</Th>
              <Th align="right">Earned</Th>
              <Th align="right">Billed</Th>
              <Th align="right">Certified</Th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <Tr key={item.boqItemId}>
                <Td className="max-w-xs"><span className="font-medium">{item.itemCode}</span> <span className="text-muted-foreground">{item.description}</span></Td>
                <Td>{item.unit}</Td>
                <Td align="right">{formatQty(item.plannedQty)}</Td>
                <Td align="right">
                  {formatQty(item.executedQty)}
                  {Math.abs(item.executedQty - item.measuredQty) > 0.0005 && (
                    <span className="block text-[11px] text-amber-700 dark:text-amber-400" title="Differs from the verified measurements because an administrator corrected it">
                      measured {formatQty(item.measuredQty)}
                    </span>
                  )}
                </Td>
                <Td align="right">{formatPercent(item.percentComplete)}</Td>
                <Td align="right">{formatQty(item.billedQty)}</Td>
                <Td align="right">{formatINR(item.plannedAmount)}</Td>
                <Td align="right">{formatINR(item.executedAmount)}</Td>
                <Td align="right">{formatINR(item.billedAmount)}</Td>
                <Td align="right">{formatINR(item.certifiedAmount)}</Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Panel>
  );
}
