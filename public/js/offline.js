/** Saves the game for playing without a connection; a new version loads once it is ready and canReload allows it. */
export function useOffline(canReload) {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  const isUpdate = Boolean(workers.controller);
  workers.addEventListener("controllerchange", () => {
    if (isUpdate && canReload()) location.reload();
  });
  workers.register("sw.js").catch(() => {});
}
