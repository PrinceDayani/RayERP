"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supplyAPI, supplyError, type PurchaseOrderDetail } from "@/lib/api/supplyAPI";
import { PoPrintView, PRINT_STYLE } from "@/components/supply/PoPrintView";

export default function PurchaseOrderPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [po, setPo] = useState<PurchaseOrderDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    supplyAPI.getPurchaseOrder(id)
      .then(setPo)
      .catch(error => {
        toast.error(supplyError(error, "Could not load the purchase order"));
        setFailed(true);
      });
  }, [id]);

  if (failed) return <p className="py-10 text-center text-sm text-muted-foreground">This purchase order could not be loaded.</p>;
  if (!po) return <Skeleton className="h-[600px] w-full" />;

  return (
    <div className="space-y-3">
      <style>{PRINT_STYLE}</style>
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="gap-1.5">
          <Link href={`/dashboard/supply/purchase-orders/${po._id}`}><ArrowLeft className="h-4 w-4" /> Back to {po.poNumber}</Link>
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border bg-muted/40 p-4">
        <PoPrintView po={po} />
      </div>
    </div>
  );
}
