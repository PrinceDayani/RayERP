import { usePermissions } from "@/hooks/usePermissions";

// Mirrors the API's equipment.* permissions; the server enforces them on every call.
export function usePlantPermissions() {
  const { hasPermission, isRoot } = usePermissions();
  const has = (permission: string) => isRoot || hasPermission(permission);
  return {
    canView: has("equipment.view"),
    canManage: has("equipment.manage"),
    canLog: has("equipment.log"),
    canApprove: has("equipment.approve"),
  };
}
