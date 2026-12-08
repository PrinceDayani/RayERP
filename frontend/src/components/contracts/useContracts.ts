import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { contractsAPI, contractsError, type ContractLookups, type Page } from "@/lib/api/contractsAPI";

// Mirrors the API's contracts permissions; the server enforces them on every call.
export function useContractsPermissions() {
  const { hasPermission, isRoot, userLevel } = usePermissions();
  const { user } = useAuth();
  const has = (permission: string) => isRoot || hasPermission(permission);
  return {
    userId: user?._id ?? "",
    isAdmin: isRoot || userLevel >= 80,
    canMeasure: has("measurements.record"),
    canVerify: has("measurements.verify"),
    canManageRa: has("rabills.manage"),
    canApproveRa: has("rabills.approve"),
    canManageSub: has("subcontract.manage"),
    canApproveSub: has("subcontract.approve"),
    canRecordLabour: has("labour.record"),
  };
}

export const emptyPage = <T>(): Page<T> => ({ items: [], pagination: { page: 1, limit: 50, total: 0, pages: 0 } });

/**
 * Loads a screen's data when `key` changes or reload() is called. Null until the first load
 * ends; later loads keep the previous data on screen, and a response overtaken by a newer one is
 * dropped. A failure shows a toast and falls back to `fallback`.
 */
export function useLoad<T>(loader: () => Promise<T>, key: string, failMessage: string, fallback: T) {
  const [data, setData] = useState<T | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    loader()
      .then(result => live && setData(result))
      .catch(error => {
        if (!live) return;
        toast.error(contractsError(error, failMessage));
        setData(fallback);
      });
    return () => {
      live = false;
    };
    // The loader is recreated each render; `key` carries what it depends on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const reload = useCallback(() => setTick(t => t + 1), []);
  return { data, reload };
}

const EMPTY_LOOKUPS: ContractLookups = { project: { _id: "", name: "" }, boqs: [], workOrders: [], people: [] };

/** BOQs, work orders and people of a project, for the pickers on the contracts pages. */
export function useContractLookups(projectId: string) {
  const { data, reload } = useLoad(() => contractsAPI.lookups(projectId), projectId, "Could not load the project's BOQ and work orders", EMPTY_LOOKUPS);
  return { lookups: data, reload };
}

/** Runs an action with a busy flag, a success toast and an error toast; resolves true on success. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action: () => Promise<unknown>, success: string, failure: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(contractsError(error, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, run };
}
