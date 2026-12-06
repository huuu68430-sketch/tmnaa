// Live social counters — كل منصة لها رقم حيّ يتحدث تلقائياً عند كل فتح/تحديث وكل 5 دقائق:
//   1) /api/social (سيرفر: Vercel Edge في الإنتاج)
//   2) قراءة مباشرة من المتصفح للمصادر المفتوحة (fxtwitter / discord / kick عبر /api/kick / r.jina.ai)
//   3) آخر رقم معروف محفوظ في المتصفح — حتى ما يختفي الرقم أبداً

export type CountPlatform = 'kick' | 'instagram' | 'tiktok' | 'twitter' | 'discord' | 'youtube' | 'whatsapp';

export interface SocialMediaStats {
  kick?: number;
  instagram?: number;
  tiktok?: number;
  twitter?: number;
  discord?: number;
  youtube?: number;
  whatsapp?: number;
}

export const HANDLES: Record<CountPlatform, string> = {
  kick: 'tmnaa',
  instagram: 'tmnaa16',
  tiktok: 'tmnaa0',
  twitter: 'tmnaa16',
  discord: 'tmfx',
  youtube: 'tmnaa1',
  whatsapp: '0029VadcjLc4Y9lnhHoOAw0a',
};

/**
 * بذرة آخر قراءة موثّقة لكل منصة — البطاقة تبدأ ممتلئة وتُحدَّث فور وصول الرد الحيّ.
 */
export const FALLBACK: SocialMediaStats = {
  kick: 327512,
  instagram: 6121,
  tiktok: 61800,
  twitter: 78573,
  discord: 18970,
  youtube: 72500,
  whatsapp: 43000,
};

const CACHE_KEY = 'tmnaa_social_cache_v3';
export const SOCIAL_TTL_MS = 5 * 60 * 1000;

async function fetchJson(url: string, timeoutMs = 9000): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.round(v);
  if (typeof v === 'string') {
    const n = parseInt(v.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function parseCompact(input: unknown): number | null {
  if (typeof input === 'number' && Number.isFinite(input) && input > 0) return Math.round(input);
  const s = String(input ?? '').replace(/,/g, '').trim();
  const m = s.match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (m[2] || '').toUpperCase();
  if (u === 'K') n *= 1e3;
  else if (u === 'M') n *= 1e6;
  else if (u === 'B') n *= 1e9;
  return Math.round(n);
}

/** القراءة المشتركة: سيرفرنا أولاً ثم مصدر مباشر من المتصفح إن تعذّر. */
async function readPlatform(p: CountPlatform): Promise<number | null> {
  try {
    const j = await fetchJson(`/api/social?platform=${p}`);
    const n = num(j?.count);
    if (n) return n;
  } catch {}
  try {
    if (p === 'twitter') {
      const d = await fetchJson(`https://api.fxtwitter.com/${HANDLES.twitter}`);
      const n = num(d?.user?.followers);
      if (n) return n;
      const res = await fetch(`https://r.jina.ai/https://x.com/${HANDLES.twitter}`, { cache: 'no-store' });
      if (res.ok) {
        const txt = await res.text();
        const m = txt.match(/([\d.,]+\s*[KMB]?)\s+Followers/i);
        const n2 = m ? parseCompact(m[1]) : null;
        if (n2) return n2;
      }
    }
    if (p === 'kick') {
      const d = await fetchJson(`/api/kick?endpoint=${encodeURIComponent(`https://kick.com/api/v2/channels/${HANDLES.kick}`)}`);
      const c = d?.channel || d;
      return num(c?.followers_count);
    }
    if (p === 'discord') {
      const d = await fetchJson(`https://discord.com/api/v9/invites/${HANDLES.discord}?with_counts=true`);
      return num(d?.approximate_member_count);
    }
    if (p === 'tiktok') {
      const res = await fetch(`https://r.jina.ai/https://www.tiktok.com/@${HANDLES.tiktok}`, { cache: 'no-store' });
      if (res.ok) {
        const txt = await res.text();
        const m = txt.match(/([\d][\d.,]*\s*[KMB]?)\s*\*{0,2}\s*Followers/);
        return m ? parseCompact(m[1]) : null;
      }
    }
  } catch {}
  return null;
}

/** آخر قيم معروفة (ولو قديمة) — عشان الرقم ما يختفي من الواجهة. */
function cachedStats(): SocialMediaStats {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed?.stats || {};
  } catch {
    return {};
  }
}

export async function getAllSocialMediaStats(): Promise<SocialMediaStats> {
  const previous = cachedStats();
  const platforms: CountPlatform[] = ['kick', 'instagram', 'tiktok', 'twitter', 'discord', 'youtube', 'whatsapp'];
  const results = await Promise.all(platforms.map(readPlatform));
  const stats: SocialMediaStats = {};
  platforms.forEach((p, i) => {
    stats[p] = results[i] || previous[p] || FALLBACK[p] || 0;
  });
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), stats }));
  } catch {}
  return stats;
}

/** رسم فوري من الكاش (ولو منتهي) — الأرقام تظهر قبل ما يوصل الرد الحيّ. */
export function readSocialCache(): (SocialMediaStats & { _fresh: boolean }) | null {
  const stats = cachedStats();
  if (!Object.keys(stats).length) return null;
  try {
    const { at } = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    return { ...stats, _fresh: Date.now() - (at || 0) < SOCIAL_TTL_MS };
  } catch {
    return { ...stats, _fresh: false };
  }
}

export function formatFollowerCount(count: number): string {
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return count ? count.toString() : '';
}

export async function getCachedSocialMediaStats(): Promise<SocialMediaStats> {
  return getAllSocialMediaStats();
}
