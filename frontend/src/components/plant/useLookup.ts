import { useEffect, useState } from "react";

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
