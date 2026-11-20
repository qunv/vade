import { createWorker, type WorkerChrome } from "./worker";

/**
 * Registers every listener synchronously: an MV3 worker is started to deliver an event and
 * only listeners added during the first turn of the script run will see it.
 */
export function registerServiceWorker(api: WorkerChrome & Pick<typeof chrome, "runtime">) {
  const worker = createWorker(api);

  void worker.restrictStorageAccess();
  api.runtime.onInstalled.addListener(() => void worker.onInstalled());
  api.runtime.onStartup.addListener(() => void worker.onStartup());
  api.alarms.onAlarm.addListener((alarm) => void worker.onAlarm(alarm));
  api.notifications.onClicked.addListener((id) => void worker.onNotificationClicked(id));
  api.contextMenus.onClicked.addListener((info, tab) => void worker.onContextMenuClicked(info, tab));
  api.tabs.onActivated.addListener((info) => void worker.onTabActivated(info));
  api.storage.onChanged.addListener((changes, area) => void worker.onStorageChanged(changes, area));
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    void worker.route(message, sender).then(sendResponse);
    return true;
  });
}
