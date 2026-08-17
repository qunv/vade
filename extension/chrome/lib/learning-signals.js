export function mistakePriority(item = {}) {
  const attempts = Math.max(1, Number(item.attempts || 0));
  const mistakes = Math.max(0, Number(item.mistakes || 0));
  const recentWrong = Math.max(0, Number(item.recent_wrong || 0));
  const errorRate = mistakes / attempts;
  return recentWrong * 100 + errorRate * 20 + mistakes;
}

export function rankByMistakes(items = [], summaries = [], keyForItem = (item) => item?.id) {
  const priority = new Map();
  for (const summary of summaries || []) {
    const key = String(summary?.target_key || "");
    if (!key) continue;
    priority.set(key, Math.max(priority.get(key) || 0, mistakePriority(summary)));
  }
  return [...items].sort((left, right) => {
    const rightScore = priority.get(String(keyForItem(right) || "")) || 0;
    const leftScore = priority.get(String(keyForItem(left) || "")) || 0;
    return rightScore - leftScore;
  });
}

export function practiceEvent({ domain, activity, targetKey, contrastKey = "", correct, durationMS = null, metadata = {} }) {
  return {
    domain,
    activity,
    target_key: String(targetKey || "").slice(0, 160),
    contrast_key: String(contrastKey || "").slice(0, 160),
    correct: correct === true,
    duration_ms: durationMS == null ? null : Math.max(0, Math.min(3600000, Number(durationMS) || 0)),
    occurred_at: new Date().toISOString(),
    metadata: Object.fromEntries(Object.entries(metadata || {}).slice(0, 8).map(([key, value]) => [String(key).slice(0, 64), typeof value === "string" ? value.slice(0, 160) : value]))
  };
}
