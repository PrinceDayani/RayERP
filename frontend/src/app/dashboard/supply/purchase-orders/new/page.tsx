"use client";

import { useRouter } from "next/navigation";
import { PoForm } from "@/components/supply/PoForm";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

export default function NewPurchaseOrderPage() {
  const router = useRouter();
  const permissions = useSupplyPermissions();

  if (!permissions.manageProcurement) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Raising purchase orders needs the procurement.manage permission.</p>;
  }

  return (
    <PoForm
      onSaved={po => router.push(`/dashboard/supply/purchase-orders/${po._id}`)}
      onCancel={() => router.push("/dashboard/supply/purchase-orders")}
    />
  );
}
