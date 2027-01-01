// Monthly SerpApi usage tracker to protect the 250-search/month free allowance.
// Uses UTC YYYY-MM key in localStorage (with in-memory fallback for Node/test runners).
// Note: client-side tracking protects single-user browser sessions; Netlify Functions
// remain stateless unless paired with an external KV store.

const STORAGE_KEY = 'vs_serpapi_usage_v1';
const DEFAULT_MONTHLY_LIMIT = 250;
const SOFT_WARNING_BUFFER = 20;

let memoryState = { month: '', used: 0 };

function getCurrentMonth() {
  return new Date().toISOString().slice(0, 7); // YYYY-MM (UTC)
}

function getMonthlyLimit() {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  const raw = Number(env.VITE_SERPAPI_MONTHLY_LIMIT);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_MONTHLY_LIMIT;
}

function readState() {
  const month = getCurrentMonth();
  try {
    if (typeof localStorage !== 'undefined') {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (parsed && parsed.month === month && Number.isFinite(Number(parsed.used))) {
        memoryState = { month, used: Math.max(0, Math.floor(Number(parsed.used))) };
        return memoryState;
      }
    }
  } catch {}
  if (memoryState.month === month) return memoryState;
  memoryState = { month, used: 0 };
  return memoryState;
}

function writeState(state) {
  memoryState = state;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {}
}

export function getSerpApiUsage() {
  const state = readState();
  const limit = getMonthlyLimit();
  const remaining = Math.max(0, limit - state.used);
  const softWarningThreshold = Math.max(1, limit - SOFT_WARNING_BUFFER);
  return {
    month: state.month,
    used: state.used,
    limit,
    remaining,
    softWarning: state.used >= softWarningThreshold && state.used < limit,
    exhausted: state.used >= limit,
  };
}

export function canCallSerpApi() {
  return !getSerpApiUsage().exhausted;
}

export function recordSerpApiUsage(count = 1) {
  const state = readState();
  const next = {
    month: state.month,
    used: Math.max(0, state.used + Math.max(0, Math.floor(Number(count) || 0))),
  };
  writeState(next);
  return getSerpApiUsage();
}

export function syncSerpApiUsage(serverUsage) {
  if (!serverUsage || !Number.isFinite(Number(serverUsage.used))) return getSerpApiUsage();
  const month = typeof serverUsage.month === 'string' && serverUsage.month.length === 7
    ? serverUsage.month
    : getCurrentMonth();
  const used = Math.max(0, Math.floor(Number(serverUsage.used)));
  if (month === getCurrentMonth()) {
    writeState({ month, used });
  }
  return getSerpApiUsage();
}

export function resetSerpApiUsage() {
  writeState({ month: getCurrentMonth(), used: 0 });
  return getSerpApiUsage();
}
