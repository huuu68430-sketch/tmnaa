export async function kickFetch(endpoint: string, cacheBust = true): Promise<any> {
    // استخدام البروكسي الخاص بنا الذي أنشأناه في Vercel
    const proxyUrl = `/api/kick?endpoint=${encodeURIComponent(endpoint)}`;

    try {
        const response = await fetch(proxyUrl, {
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`Proxy failed with status ${response.status}`);
        }
        
        const data = await response.json();
        return data;

    } catch (error) {
        console.error(`[kickFetch] Failed for ${endpoint}:`, error);
        return null; // في حالة الفشل، نرجع null بأمان
    }
}

/**
 * يربط قائمة البثوث من v2 بمعرّفات الفيديو الحقيقية من web.kick.com
 * لأن روابط kick.com/<channel>/videos/<id> تستخدم معرّف web.kick.com (مثل 01a231c0-...)
 */
export function attachWebVodIds<T extends Record<string, any>>(videos: T[], webVideosRaw: any): T[] {
    const webList: any[] = Array.isArray(webVideosRaw?.data) ? webVideosRaw.data : [];
    if (!webList.length || !videos.length) return videos;

    const toMs = (s: unknown) => {
        if (!s) return NaN;
        const str = String(s).trim();
        const iso = str.includes('T') ? str : `${str.replace(' ', 'T')}Z`;
        return new Date(iso).getTime();
    };

    return videos.map((v, idx) => {
        const vMs = toMs(v?.start_time || v?.created_at);
        const vTitle = String(v?.session_title || v?.title || '').trim();
        const match =
            webList.find((w) => Number.isFinite(vMs) && Math.abs(toMs(w?.start_time) - vMs) < 10 * 60_000) ||
            (vTitle ? webList.find((w) => String(w?.title || '').trim() === vTitle) : undefined) ||
            webList[idx];
        return match?.id ? { ...v, vod_id: String(match.id) } : v;
    });
}
