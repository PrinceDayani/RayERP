"use client";

import { Truck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PlantNav } from "@/components/plant/PlantNav";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

export default function PlantLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { canView } = usePlantPermissions();

  if (!user && loading) return null;
  if (!canView) {
    return (
      <div className="container-responsive py-10 text-center text-sm text-muted-foreground">
        You do not have access to plant and machinery.
      </div>
    );
  }

  return (
    <div className="container-responsive space-y-4 py-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#970E2C]/10 p-2">
          <Truck className="h-5 w-5 text-[#970E2C]" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Plant & Machinery</h1>
          <p className="text-sm text-muted-foreground">Equipment register, site deployments, daily logbook, hire bills and maintenance</p>
        </div>
      </div>
      <PlantNav />
      {children}
    </div>
  );
}
