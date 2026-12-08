/** Material reconciliation: net issued quantity against BOQ-based expected consumption. Pure. */

export interface IssuedTotal {
  itemId: string;
  /** Net of returns. */
  quantity: number;
  value: number;
}

export interface NormInput {
  boqItemId: string;
  components: { itemId: string; qtyPerUnit: number }[];
}

export interface BoqItemInput {
  boqItemId: string;
  itemCode: string;
  description: string;
  unit: string;
  executedQty: number;
  plannedQty: number;
}

export interface ReconciliationSource {
  boqItemId: string;
  itemCode: string;
  description: string;
  unit: string;
  executedQty: number;
  plannedQty: number;
  qtyPerUnit: number;
  expectedQty: number;
}

export interface ReconciliationRow {
  itemId: string;
  issuedQty: number;
  issuedValue: number;
  /** null when no norm covers the item. */
  expectedQty: number | null;
  plannedQty: number | null;
  varianceQty: number | null;
  variancePct: number | null;
  sources: ReconciliationSource[];
}

const round3 = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** expected = executed BOQ quantity x qty per unit, summed over every norm naming the item. */
export const reconcile = (issued: IssuedTotal[], norms: NormInput[], boqItems: BoqItemInput[]): ReconciliationRow[] => {
  const boqById = new Map(boqItems.map(b => [b.boqItemId, b]));
  const rows = new Map<string, ReconciliationRow>();
  const row = (itemId: string) => {
    let existing = rows.get(itemId);
    if (!existing) {
      existing = { itemId, issuedQty: 0, issuedValue: 0, expectedQty: null, plannedQty: null, varianceQty: null, variancePct: null, sources: [] };
      rows.set(itemId, existing);
    }
    return existing;
  };

  for (const norm of norms) {
    const boq = boqById.get(norm.boqItemId);
    if (!boq) continue;
    for (const component of norm.components) {
      const target = row(component.itemId);
      const expectedQty = round3(boq.executedQty * component.qtyPerUnit);
      target.expectedQty = round3((target.expectedQty ?? 0) + expectedQty);
      target.plannedQty = round3((target.plannedQty ?? 0) + boq.plannedQty * component.qtyPerUnit);
      target.sources.push({ ...boq, qtyPerUnit: component.qtyPerUnit, expectedQty });
    }
  }

  for (const total of issued) {
    const target = row(total.itemId);
    target.issuedQty = round3(total.quantity);
    target.issuedValue = round2(total.value);
  }

  for (const target of rows.values()) {
    if (target.expectedQty === null) continue;
    target.varianceQty = round3(target.issuedQty - target.expectedQty);
    target.variancePct = target.expectedQty > 0 ? round2((target.varianceQty / target.expectedQty) * 100) : null;
  }

  return Array.from(rows.values());
};
