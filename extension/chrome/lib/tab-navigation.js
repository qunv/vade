// Manual-activation tabs: arrows move focus, Enter/Space activate the choice.
// Native links keep route/history behavior; no learning state is stored here.
export function initializeTabNavigation(root) {
  const document = root.ownerDocument;
  const tabsIn = (list) => [...list.querySelectorAll('[role="tab"]')].filter((tab) => !tab.disabled && tab.closest('[role="tablist"]') === list);
  const sync = () => {
    for (const list of root.querySelectorAll('[role="tablist"]')) {
      const tabs = tabsIn(list);
      const focused = tabs.find((tab) => tab === document.activeElement);
      const current = focused || tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
      for (const tab of tabs) tab.tabIndex = tab === current ? 0 : -1;
    }
  };
  root.addEventListener("keydown", (event) => {
    const tab = event.target.closest?.('[role="tab"]');
    const list = tab?.closest('[role="tablist"]');
    if (!tab || !list || !root.contains(list) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === " " && tab.matches("a[href]")) {
      event.preventDefault();
      tab.click();
      return;
    }
    const tabs = tabsIn(list);
    const vertical = list.getAttribute("aria-orientation") === "vertical";
    const nextKey = vertical ? "ArrowDown" : "ArrowRight";
    const previousKey = vertical ? "ArrowUp" : "ArrowLeft";
    let next;
    if (event.key === nextKey) next = tabs[(tabs.indexOf(tab) + 1) % tabs.length];
    else if (event.key === previousKey) next = tabs[(tabs.indexOf(tab) + tabs.length - 1) % tabs.length];
    else if (event.key === "Home") next = tabs[0];
    else if (event.key === "End") next = tabs.at(-1);
    if (!next) return;
    event.preventDefault();
    for (const item of tabs) item.tabIndex = item === next ? 0 : -1;
    next.focus();
  });
  const observer = new MutationObserver(sync);
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  sync();
  return () => observer.disconnect();
}
