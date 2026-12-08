import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { supplyAPI, supplyError, type ReferenceData } from "@/lib/api/supplyAPI";

// Units, GST slabs, states and adjustment reasons change only with a deploy; load them once per session.
let cached: ReferenceData | null = null;
let inFlight: Promise<ReferenceData> | null = null;

export function useReference(): ReferenceData | null {
  const [data, setData] = useState<ReferenceData | null>(cached);

  useEffect(() => {
    if (cached) return;
    let live = true;
    inFlight ??= supplyAPI.reference().then(result => (cached = result)).finally(() => { inFlight = null; });
    inFlight
      .then(result => live && setData(result))
      .catch(error => live && toast.error(supplyError(error, "Could not load units, GST rates and states")));
    return () => { live = false; };
  }, []);

  return data;
}
