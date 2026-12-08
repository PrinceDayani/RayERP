"use client";

import { useEffect, useState } from "react";
import { supplyAPI } from "@/lib/api/supplyAPI";
import { formatQty, formatRate } from "./format";

/** Quantity and average cost of one item in one store, shown under a document line. */
export function StockHint({ storeId, item }: { storeId?: string; item?: { _id: string; code: string; unit: string } | null }) {
  const [balance, setBalance] = useState<{ quantity: number; avgCost: number } | null | undefined>(undefined);

  useEffect(() => {
    if (!storeId || !item) { setBalance(undefined); return; }
    let live = true;
    setBalance(undefined);
    supplyAPI.stockSummary({ store: storeId, q: item.code, includeZero: true, limit: 20 })
      .then(result => {
        if (!live) return;
        const row = result.rows.find(r => r.item._id === item._id);
        setBalance(row ? { quantity: row.quantity, avgCost: row.avgCost } : null);
      })
      .catch(() => live && setBalance(undefined));
    return () => { live = false; };
  }, [storeId, item]);

  if (!storeId || !item || balance === undefined) return null;
  if (balance === null) return <p className="text-xs text-muted-foreground">None in this store</p>;
  return (
    <p className="text-xs text-muted-foreground">
      In stock {formatQty(balance.quantity)} {item.unit} · avg {formatRate(balance.avgCost)}
    </p>
  );
}
