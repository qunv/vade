// P0 placeholder. MV3 module service workers cannot use dynamic import();
// scripts/check-build.mjs enforces that on the built file.
chrome.runtime.onInstalled.addListener(() => {
  console.info(`Vade worker ${chrome.runtime.getManifest().version} installed`);
});
