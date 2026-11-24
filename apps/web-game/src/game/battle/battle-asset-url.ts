// The standalone playtest supplies embedded images so canvas pixels stay readable on file URLs.
declare const TDVM_PLAYTEST_IMAGES: Record<string, string> | undefined;

export function battleAssetUrl(path: string) {
  return typeof TDVM_PLAYTEST_IMAGES === 'undefined' ? path : TDVM_PLAYTEST_IMAGES[path] ?? path;
}
