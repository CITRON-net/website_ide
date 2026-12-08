/**
 * Where verified toolchain files are kept between visits (WEB-04).
 *
 * The store is a cache of replaceable assets, kept apart from the user's
 * documents: the browser may evict it, the app may clear it, and losing it
 * only means downloading the bundle again. The loader stores a file only
 * after verifying it, and verifies it again every time it reads it back,
 * reading no more than the manifest's size for it. A damaged or altered copy
 * is therefore never used.
 */

/** Verified bundle files, by bundle ID and file name. */
export interface BundleStore {
  /** The stored file, to be read like a download, or null if there is none. */
  get(bundleId: string, file: string): Promise<Response | null>;
  put(bundleId: string, file: string, bytes: Uint8Array): Promise<void>;
  delete(bundleId: string, file: string): Promise<void>;
}

/** Name of the Cache Storage cache that holds toolchain files, and nothing else. */
export const TOOLCHAIN_CACHE = "klisson-toolchain";

/**
 * The key of a stored file: a URL on a reserved domain (RFC 2606), so that a
 * stored file does not depend on where the bundle was downloaded from, and no
 * request ever reaches or is answered from it.
 */
export const storeKey = (bundleId: string, file: string): string =>
  `https://toolchain.klisson.invalid/${encodeURIComponent(bundleId)}/${encodeURIComponent(file)}`;

/**
 * A store in the browser's Cache Storage, shared by the origin's pages and
 * workers (secure contexts only). Every toolchain version uses the same cache;
 * keys start with the bundle ID, so versions never mix.
 */
export function cacheStorageStore(cacheName = TOOLCHAIN_CACHE): BundleStore {
  let opened: Promise<Cache> | null = null;
  const cache = (): Promise<Cache> => (opened ??= caches.open(cacheName));
  return {
    async get(bundleId, file) {
      return (await (await cache()).match(storeKey(bundleId, file))) ?? null;
    },
    async put(bundleId, file, bytes) {
      const response = new Response(bytes as BodyInit, {
        headers: { "content-type": "application/octet-stream" },
      });
      await (await cache()).put(storeKey(bundleId, file), response);
    },
    async delete(bundleId, file) {
      await (await cache()).delete(storeKey(bundleId, file));
    },
  };
}
