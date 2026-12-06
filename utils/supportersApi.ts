// لوحة المتصدرين — دكان (creators.sa unified) أولاً، وإذا كان فارغاً تُجلب لوحة متصدري كيك الحية.
// المسار: بروكسي /api/kick (بلا CORS) ← مباشر ← لوحة متصدري كيك الحية ← كاش.

import { kickFetch } from './kickApi';

export interface TipDonor {
  name: string;
  rank: number;
  source?: 'dokan' | 'kick';
}

export type TipInterval = 'all' | 'week' | 'month';

const DOKAN_BASE = 'https://api.creators.sa/v1/kebab/unified/tmnaa/leaderboard';
const KICK_LEADERBOARD_URL = 'https://kick.com/api/v2/channels/tmnaa/leaderboards';

const CACHE_PREFIX = 'tmnaa_tipboard_v2_';
const TIP_TTL_MS = 5 * 60 * 1000;

const DURATION_OF: Record<TipInterval, string> = {
  all: 'lifetime',
  month: 'monthly',
  week: 'weekly',
};

const cacheKey = (interval: TipInterval): string => `${CACHE_PREFIX}${interval}`;

// الرد مصفوفة مرتبة تنازلياً بمجموع الدعم ولا تحمل حقل rank، فتُشتق الرتبة من موضعها
function normalizeDokan(input: any): TipDonor[] {
  const arr = Array.isArray(input) ? input : Array.isArray(input?.data) ? input.data : [];
  return arr
    .filter((d: any) => d && typeof d.uname === 'string' && d.uname.trim())
    .map((d: any, i: number) => ({ name: d.uname.trim(), rank: Number(d.rank) || i + 1, source: 'dokan' as const }))
    .sort((a: TipDonor, b: TipDonor) => a.rank - b.rank)
    .slice(0, 10);
}

function normalizeKickLeaderboard(raw: any, interval: TipInterval): TipDonor[] | null {
  const data = raw?.data || raw;
  if (!data || typeof data !== 'object') return null;
  const arr =
    interval === 'all'
      ? data.gifts
      : interval === 'month'
        ? data.gifts_month
        : data.gifts_week;
  if (!Array.isArray(arr)) return null;
  return arr
    .filter((d: any) => d && typeof d.username === 'string' && d.username.trim())
    .map((d: any, i: number) => ({
      name: d.username.trim(),
      rank: i + 1,
      source: 'kick' as const,
    }))
    .slice(0, 10);
}

async function fetchKickLeaderboard(interval: TipInterval): Promise<TipDonor[] | null> {
  try {
    const raw = await kickFetch(KICK_LEADERBOARD_URL);
    const list = normalizeKickLeaderboard(raw, interval);
    if (list) return list;
  } catch {}
  return null;
}

function readCache(key: string): TipDonor[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { at, list } = JSON.parse(raw);
    if (!Array.isArray(list)) return null;
    if (Date.now() - at > TIP_TTL_MS) return null;
    return list;
  } catch {
    return null;
  }
}

function writeCache(key: string, list: TipDonor[]): void {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), list }));
  } catch {}
}

/** مصفوفة فارغة = المصدر يعمل ولا داعمين في الفترة. null = تعذّر الوصول للمصدر. */
export async function getTipLeaderboard(interval: TipInterval): Promise<TipDonor[] | null> {
  const key = cacheKey(interval);
  const url = `${DOKAN_BASE}?limit=10&duration=${DURATION_OF[interval]}`;

  const fresh = readCache(key);
  if (fresh) return fresh;

  // 1) دكان عبر البروكسي — إذا عاد ببيانات نعتمدها فوراً
  try {
    const raw = await kickFetch(url);
    const list = normalizeDokan(raw);
    if (list.length) {
      writeCache(key, list);
      return list;
    }
  } catch {}
  // 2) دكان مباشر
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(t);
    if (res.ok) {
      const raw = await res.json();
      const list = normalizeDokan(raw);
      if (list.length) {
        writeCache(key, list);
        return list;
      }
    }
  } catch {}
  // 3) لوحة متصدري كيك الحية (عندما يكون دكان فارغاً أو متعطلاً)
  const kickList = await fetchKickLeaderboard(interval);
  if (kickList) {
    writeCache(key, kickList);
    return kickList;
  }
  // 3) stale cache (even expired — better than nothing)
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const { list } = JSON.parse(raw);
      if (Array.isArray(list)) return list;
    }
  } catch {}
  return null;
}
