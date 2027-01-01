export const TSF_DEBUG_STORAGE_KEY = "tsf.debug";

/** Gate debug-only UI; off unless `?debug=1` or localStorage `tsf.debug === '1'`. */
export function isDebugEnabled(
  location: Pick<Location, "search"> = window.location,
  storage: Pick<Storage, "getItem"> = window.localStorage,
): boolean {
  if (new URLSearchParams(location.search).get("debug") === "1") {
    return true;
  }
  return storage.getItem(TSF_DEBUG_STORAGE_KEY) === "1";
}