export interface InstagramMediaResult {
  playable: boolean;
  configured: boolean;
  mp4Url?: string;
  thumbnailUrl?: string;
  source?: 'instagram_graph_api';
  reason?: string;
}

interface GraphMediaItem {
  id?: string;
  shortcode?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
}

const SHORTCODE_REGEX = /^[A-Za-z0-9_-]{5,32}$/;
const CACHE_TTL_MS = 10 * 60 * 1000;

let cachedMediaList: GraphMediaItem[] = [];
let cacheExpiresAt = 0;

function isSafeHttpsUrl(value?: string): boolean {
  if (!value || typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractShortcode(input?: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (SHORTCODE_REGEX.test(trimmed)) return trimmed;

  const match = trimmed.match(/instagram\.com\/(?:reels?|p|tv|share\/reel)\/([A-Za-z0-9_-]{5,32})/i)
    || trimmed.match(/instagr\.am\/(?:reels?|p|share\/reel)\/([A-Za-z0-9_-]{5,32})/i);
  if (match && SHORTCODE_REGEX.test(match[1])) {
    return match[1];
  }
  return null;
}

async function fetchAccountMedia(token: string): Promise<GraphMediaItem[]> {
  if (cachedMediaList.length > 0 && Date.now() < cacheExpiresAt) {
    return cachedMediaList;
  }

  const endpoint =
    'https://graph.instagram.com/me/media?fields=id,shortcode,media_type,media_url,thumbnail_url,permalink&limit=50';

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    }
  });

  if (!response.ok) {
    return [];
  }

  const json: any = await response.json().catch(() => null);
  const items: GraphMediaItem[] = Array.isArray(json?.data) ? json.data : [];
  if (items.length > 0) {
    cachedMediaList = items;
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
  }
  return items;
}

/**
 * Resolves an Instagram Reel/Video shortcode to a direct HTTPS MP4 stream
 * strictly via the official Instagram Graph API when INSTAGRAM_ACCESS_TOKEN is configured.
 * Never leaks credentials and never fetches arbitrary user-supplied URLs.
 */
export async function resolveInstagramMedia(rawIdOrUrl?: string): Promise<InstagramMediaResult> {
  const shortcode = extractShortcode(rawIdOrUrl);
  if (!shortcode) {
    return { playable: false, configured: false, reason: 'Invalid Instagram shortcode.' };
  }

  const token = String(process.env.INSTAGRAM_ACCESS_TOKEN || '').trim();
  if (!token) {
    return {
      playable: false,
      configured: false,
      reason: 'INSTAGRAM_ACCESS_TOKEN is not configured on the server.'
    };
  }

  try {
    const items = await fetchAccountMedia(token);
    const matched = items.find((item) => {
      if (item.shortcode && item.shortcode === shortcode) return true;
      if (typeof item.permalink === 'string' && item.permalink.includes(`/${shortcode}/`)) {
        return true;
      }
      return false;
    });

    if (!matched) {
      return {
        playable: false,
        configured: true,
        reason: 'Matching Reel was not found in the connected Instagram account.'
      };
    }

    if (matched.media_type === 'VIDEO' && isSafeHttpsUrl(matched.media_url)) {
      return {
        playable: true,
        configured: true,
        mp4Url: matched.media_url,
        thumbnailUrl: isSafeHttpsUrl(matched.thumbnail_url) ? matched.thumbnail_url : undefined,
        source: 'instagram_graph_api'
      };
    }

    return {
      playable: false,
      configured: true,
      thumbnailUrl: isSafeHttpsUrl(matched.thumbnail_url) ? matched.thumbnail_url : undefined,
      reason: 'Connected Instagram media item does not expose a direct video stream.'
    };
  } catch {
    return {
      playable: false,
      configured: true,
      reason: 'Failed to contact Instagram Graph API.'
    };
  }
}
