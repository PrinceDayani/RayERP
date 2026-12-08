import { usePermissions } from "@/hooks/usePermissions";

// Mirrors the API's inventory.* and procurement.* permissions; the server enforces them on every call.
export function useSupplyPermissions() {
  const { hasPermission, isRoot } = usePermissions();
  const has = (permission: string) => isRoot || hasPermission(permission);

  const manageInventory = has("inventory.manage");
  const receive = has("inventory.receive");
  const issue = has("inventory.issue");
  const transfer = has("inventory.transfer");
  const adjust = has("inventory.adjust");
  const viewInventory = has("inventory.view") || manageInventory || receive || issue || transfer || adjust;

  const manageProcurement = has("procurement.manage");
  const approve = has("procurement.approve");
  const request = has("procurement.request");
  const viewProcurement = has("procurement.view") || manageProcurement || approve;

  return {
    viewInventory,
    manageInventory,
    receive,
    issue,
    transfer,
    adjust,
    viewProcurement,
    manageProcurement,
    approve,
    request,
    viewPurchaseOrders: viewProcurement || receive,
    viewMaterialRequests: viewProcurement || request,
    any: viewInventory || viewProcurement || request,
  };
}

export type SupplyPermissions = ReturnType<typeof useSupplyPermissions>;
