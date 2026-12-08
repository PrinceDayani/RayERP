"use client";

import { Warehouse } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { SupplyNav } from "@/components/supply/SupplyNav";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

export default function SupplyLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const permissions = useSupplyPermissions();

  if (!user && loading) return null;
  if (!permissions.any) {
    return (
      <div className="container-responsive py-10 text-center text-sm text-muted-foreground">
        You do not have access to stores and procurement.
      </div>
    );
  }

  return (
    <div className="container-responsive space-y-4 py-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#970E2C]/10 p-2">
          <Warehouse className="h-5 w-5 text-[#970E2C]" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Stores & Procurement</h1>
          <p className="text-sm text-muted-foreground">Site stores, stock, material requests, quotations, purchase orders and goods receipts</p>
        </div>
      </div>
      <SupplyNav permissions={permissions} />
      {children}
    </div>
  );
}
