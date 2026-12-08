import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { plantError, type Page } from "@/lib/api/plantAPI";

/**
 * Loads picker options while `enabled`, reloading when `key` changes. Null while loading; an
 * empty list if the request fails, so the picker shows "none" rather than spinning.
 */
export function useLookup<T>(loader: () => Promise<T[]>, enabled: boolean, key = ""): T[] | null {
  const [items, setItems] = useState<T[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setItems(null);
    loader()
      .then(data => live && setItems(data))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
    // The loader is recreated each render; `key` carries what it depends on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  return items;
}

export const emptyPage = <T>(): Page<T> => ({ items: [], pagination: { page: 1, limit: 50, total: 0, pages: 0 } });

/**
 * Loads a screen's data when `key` changes or reload() is called. Null until the first load
 * ends; later loads keep the previous data on screen, and a response overtaken by a newer
 * request is dropped. A failure shows a toast and falls back to `fallback`.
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
        toast.error(plantError(error, failMessage));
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
