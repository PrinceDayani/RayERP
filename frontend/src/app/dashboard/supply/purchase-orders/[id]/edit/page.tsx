"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { supplyAPI, supplyError, type PurchaseOrderDetail } from "@/lib/api/supplyAPI";
import { PoForm } from "@/components/supply/PoForm";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

export default function EditPurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const permissions = useSupplyPermissions();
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

  const back = () => router.push(`/dashboard/supply/purchase-orders/${id}`);

  if (!permissions.manageProcurement) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Editing purchase orders needs the procurement.manage permission.</p>;
  }
  if (failed) return <p className="py-10 text-center text-sm text-muted-foreground">This purchase order could not be loaded.</p>;
  if (!po) return <Skeleton className="h-96 w-full" />;
  if (po.status !== "draft") {
    return <p className="py-10 text-center text-sm text-muted-foreground">Only a draft purchase order can be edited; {po.poNumber} is {po.status.replace(/_/g, " ")}.</p>;
  }

  return <PoForm po={po} onSaved={back} onCancel={back} />;
}
