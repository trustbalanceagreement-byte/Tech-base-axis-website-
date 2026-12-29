import React, { useState, useEffect, useRef } from 'react';
import { Skeleton } from './ui/Skeleton';
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Film, 
  Image as ImageIcon,
  Instagram,
  Youtube,
  Video
} from 'lucide-react';

interface ProjectMediaPlayerProps {
  imageUrl?: string;
  videoUrl?: string;
  title?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Extract Instagram Post or Reel ID from various URL formats:
 * - https://www.instagram.com/reel/C7abc123/
 * - https://www.instagram.com/reels/C7abc123/
 * - https://www.instagram.com/share/reel/C7abc123/
 * - https://www.instagram.com/p/C7abc123/?utm_source=...
 * - https://instagr.am/reel/C7abc123/
 */
export function extractInstagramId(url?: string): { id: string; type: 'reel' | 'p' } | null {
  if (!url) return null;
  const clean = url.trim();

  // Supports /reel/ID, /reels/ID, /share/reel/ID, and /{username}/reel/ID
  const reelMatch =
    clean.match(/instagram\.com\/(?:[^/?#]+\/)?(?:reels?|share\/reel)\/([A-Za-z0-9_-]+)/i) ||
    clean.match(/instagr\.am\/(?:reels?|share\/reel)\/([A-Za-z0-9_-]+)/i);
  if (reelMatch) return { id: reelMatch[1], type: 'reel' };

  // Supports /p/ID and /{username}/p/ID
  const postMatch =
    clean.match(/instagram\.com\/(?:[^/?#]+\/)?p\/([A-Za-z0-9_-]+)/i) ||
    clean.match(/instagr\.am\/p\/([A-Za-z0-9_-]+)/i);
  if (postMatch) return { id: postMatch[1], type: 'p' };

  const tvMatch = clean.match(/instagram\.com\/(?:[^/?#]+\/)?tv\/([A-Za-z0-9_-]+)/i);
  if (tvMatch) return { id: tvMatch[1], type: 'reel' };

  return null;
}

/**
 * Extract YouTube ID (standard videos, shorts, live, youtu.be)
 */
export function extractYouTubeId(url?: string): string | null {
  if (!url) return null;
  const match = url.trim().match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts|live)\/|.*[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return match ? match[1] : null;
}

/**
 * Extract Vimeo Video ID
 */
export function extractVimeoId(url?: string): string | null {
  if (!url) return null;
  const match = url.trim().match(
    /(?:vimeo\.com\/(?:video\/|channels\/(?:\w+\/)?|groups\/[^/]*\/videos\/|album\/(?:\d+\/)?video\/|))([0-9]+)/i
  );
  return match ? match[1] : null;
}

export type ParsedMediaPlatform =
  | 'instagram'
  | 'youtube'
  | 'vimeo'
  | 'dailymotion'
  | 'loom'
  | 'streamable'
  | 'gdrive'
  | 'facebook'
  | 'direct_video'
  | 'image'
  | 'generic_iframe';

export interface ParsedMediaInfo {
  platform: ParsedMediaPlatform;
  label: string;
  normalizedUrl: string;
  embedUrl?: string;
  instagram?: { id: string; type: 'reel' | 'p' };
  youTubeId?: string;
  vimeoId?: string;
  isVideo: boolean;
}

export function isSafeMediaHttpUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:image/') || trimmed.startsWith('data:video/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseMediaUrl(raw?: string): ParsedMediaInfo | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !isSafeMediaHttpUrl(trimmed)) return null;

  // 1. Instagram Reel / Post / TV (cleanly strip tracking params)
  const ig = extractInstagramId(trimmed);
  if (ig) {
    const normalizedUrl = `https://www.instagram.com/${ig.type}/${ig.id}/`;
    return {
      platform: 'instagram',
      label: 'Instagram Reel',
      normalizedUrl,
      embedUrl: `${normalizedUrl}embed/`,
      instagram: ig,
      isVideo: true
    };
  }

  // 2. YouTube / Shorts / Live
  const yt = extractYouTubeId(trimmed);
  if (yt) {
    return {
      platform: 'youtube',
      label: 'YouTube HD',
      normalizedUrl: `https://www.youtube.com/watch?v=${yt}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1&playsinline=1`,
      youTubeId: yt,
      isVideo: true
    };
  }

  // 3. Vimeo
  const vm = extractVimeoId(trimmed);
  if (vm) {
    return {
      platform: 'vimeo',
      label: 'Vimeo HD',
      normalizedUrl: `https://vimeo.com/${vm}`,
      embedUrl: `https://player.vimeo.com/video/${vm}?autoplay=0&title=0&byline=0`,
      vimeoId: vm,
      isVideo: true
    };
  }

  // 4. Dailymotion
  const dm = trimmed.match(/(?:dailymotion\.com\/video\/|dai\.ly\/)([a-zA-Z0-9]+)/i);
  if (dm) {
    return {
      platform: 'dailymotion',
      label: 'Dailymotion Video',
      normalizedUrl: `https://www.dailymotion.com/video/${dm[1]}`,
      embedUrl: `https://www.dailymotion.com/embed/video/${dm[1]}`,
      isVideo: true
    };
  }

  // 5. Loom
  const loom = trimmed.match(/loom\.com\/(?:share|embed)\/([a-f0-9-]+)/i);
  if (loom) {
    return {
      platform: 'loom',
      label: 'Loom Video',
      normalizedUrl: `https://www.loom.com/share/${loom[1]}`,
      embedUrl: `https://www.loom.com/embed/${loom[1]}`,
      isVideo: true
    };
  }

  // 6. Streamable
  const streamable = trimmed.match(/streamable\.com\/(?:e\/)?([a-zA-Z0-9]+)/i);
  if (streamable) {
    return {
      platform: 'streamable',
      label: 'Streamable Video',
      normalizedUrl: `https://streamable.com/${streamable[1]}`,
      embedUrl: `https://streamable.com/e/${streamable[1]}`,
      isVideo: true
    };
  }

  // 7. Google Drive video/file preview
  const gdrive = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i)
    || trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i);
  if (gdrive) {
    return {
      platform: 'gdrive',
      label: 'Google Drive Video',
      normalizedUrl: `https://drive.google.com/file/d/${gdrive[1]}/view`,
      embedUrl: `https://drive.google.com/file/d/${gdrive[1]}/preview`,
      isVideo: true
    };
  }

  // 8. Facebook Reel / Watch / Share / Video
  if (/(?:facebook\.com\/(?:reel\/|watch|share\/[rv]\/|.*\/videos\/)|fb\.watch\/)/i.test(trimmed)) {
    return {
      platform: 'facebook',
      label: 'Facebook Video',
      normalizedUrl: trimmed,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false`,
      isVideo: true
    };
  }

  // 9. Direct Video Streams (.mp4, .webm, .ogg, .mov, .m4v, .m3u8, blob:, data:video/)
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:video/') ||
    /\.(mp4|webm|ogg|mov|m4v|m3u8)(\?.*)?$/i.test(trimmed) ||
    trimmed.includes('/storage/v1/object/public/') && /\/videos\//i.test(trimmed)
  ) {
    return {
      platform: 'direct_video',
      label: 'Direct Video Stream',
      normalizedUrl: trimmed,
      isVideo: true
    };
  }

  // 10. Direct Image URLs
  if (
    trimmed.startsWith('data:image/') ||
    /\.(png|jpe?g|webp|svg|gif|avif)(\?.*)?$/i.test(trimmed)
  ) {
    return {
      platform: 'image',
      label: 'Web Image URL',
      normalizedUrl: trimmed,
      isVideo: false
    };
  }

  // 11. Any other HTTP(S) embed/video URL -> sandboxed inline iframe
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      platform: 'generic_iframe',
      label: 'Embedded Web Player',
      normalizedUrl: trimmed,
      embedUrl: trimmed,
      isVideo: true
    };
  }

  return null;
}

/**
 * Returns true strictly for direct uploaded/hosted video files (MP4, WebM, MOV, blob:, data:video/)
 * so smart border/frame mapping applies ONLY to uploaded videos and leaves YouTube/Vimeo/Instagram/iframes untouched.
 */
export function isUploadedDirectVideoUrl(videoUrl?: string): boolean {
  if (!videoUrl || typeof videoUrl !== 'string') return false;
  const parsed = parseMediaUrl(videoUrl);
  return Boolean(parsed && parsed.platform === 'direct_video');
}

interface VideoCropBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface SmartVideoFrameMap {
  naturalWidth: number;
  naturalHeight: number;
  crop: VideoCropBounds;
  activeAspectRatio: number;
  borderDetected: boolean;
}

const ZERO_CROP: VideoCropBounds = { left: 0, top: 0, right: 0, bottom: 0 };

/**
 * Scans a decoded video frame on an offscreen canvas to detect uniform black/near-black
 * letterbox or pillarbox bars along all 4 edges (left, right, top, bottom).
 * Returns normalized crop fractions (0..0.45) and exact active aspect ratio.
 */
function detectVideoContentBounds(video: HTMLVideoElement): VideoCropBounds | null {
  const natW = video.videoWidth;
  const natH = video.videoHeight;
  if (!natW || !natH || video.readyState < 2) return null;

  const maxScanDim = 160;
  const scale = Math.min(1, maxScanDim / Math.max(natW, natH));
  const w = Math.max(24, Math.round(natW * scale));
  const h = Math.max(24, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  try {
    ctx.drawImage(video, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // Quick luminance helper
    const lumaAt = (x: number, y: number): number => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };

    // Skip nearly all-black frames (e.g., fade-in at t=0) so we never over-crop
    let brightSamples = 0;
    let totalSamples = 0;
    const stepX = Math.max(1, Math.floor(w / 24));
    const stepY = Math.max(1, Math.floor(h / 24));
    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        totalSamples++;
        if (lumaAt(x, y) > 26) brightSamples++;
      }
    }
    if (totalSamples === 0 || brightSamples / totalSamples < 0.06) {
      return null;
    }

    const avgThreshold = 20;
    const pixelThreshold = 34;
    const minDarkRatio = 0.94;

    const isDarkColumn = (x: number): boolean => {
      let sum = 0;
      let darkCount = 0;
      for (let y = 0; y < h; y++) {
        const l = lumaAt(x, y);
        sum += l;
        if (l <= pixelThreshold) darkCount++;
      }
      return sum / h <= avgThreshold && darkCount / h >= minDarkRatio;
    };

    const isDarkRow = (y: number): boolean => {
      let sum = 0;
      let darkCount = 0;
      for (let x = 0; x < w; x++) {
        const l = lumaAt(x, y);
        sum += l;
        if (l <= pixelThreshold) darkCount++;
      }
      return sum / w <= avgThreshold && darkCount / w >= minDarkRatio;
    };

    const maxCropX = Math.floor(w * 0.36);
    const maxCropY = Math.floor(h * 0.36);

    let leftPx = 0;
    while (leftPx < maxCropX && isDarkColumn(leftPx)) leftPx++;

    let rightPx = 0;
    while (rightPx < maxCropX && isDarkColumn(w - 1 - rightPx)) rightPx++;

    let topPx = 0;
    while (topPx < maxCropY && isDarkRow(topPx)) topPx++;

    let bottomPx = 0;
    while (bottomPx < maxCropY && isDarkRow(h - 1 - bottomPx)) bottomPx++;

    // Ignore negligible noise (< 2.5% of dimension)
    const minFrac = 0.025;
    const left = leftPx / w >= minFrac ? leftPx / w : 0;
    const right = rightPx / w >= minFrac ? rightPx / w : 0;
    const top = topPx / h >= minFrac ? topPx / h : 0;
    const bottom = bottomPx / h >= minFrac ? bottomPx / h : 0;

    // Ensure at least 35% of each axis remains visible
    if (1 - left - right < 0.35 || 1 - top - bottom < 0.35) {
      return ZERO_CROP;
    }

    return { left, top, right, bottom };
  } catch {
    // Tainted canvas (external non-CORS video) -> skip pixel scan gracefully
    return null;
  }
}

export const ProjectMediaPlayer: React.FC<ProjectMediaPlayerProps> = ({
  imageUrl,
  videoUrl,
  title = 'Project Media',
  compact = false,
  className = ''
}) => {
  const hasImage = Boolean(imageUrl && imageUrl.trim().length > 0);
  const hasVideo = Boolean(videoUrl && videoUrl.trim().length > 0);

  // Strictly ONE media mode: if a video/embed URL exists show ONLY video; otherwise show ONLY image.
  const activeMedia: 'video' | 'image' = hasVideo ? 'video' : 'image';

  const parsedVideo = hasVideo ? parseMediaUrl(videoUrl) : null;
  const instagramData = parsedVideo?.instagram || null;
  const youTubeId = parsedVideo?.youTubeId || null;
  const vimeoId = parsedVideo?.vimeoId || null;
  const isIframeEmbed = Boolean(
    parsedVideo &&
      parsedVideo.platform !== 'instagram' &&
      parsedVideo.platform !== 'youtube' &&
      parsedVideo.platform !== 'vimeo' &&
      parsedVideo.embedUrl
  );
  const isDirectVideo = hasVideo && !instagramData && !youTubeId && !vimeoId && !isIframeEmbed;

  // Native video player state & smart border/frame map
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [videoError, setVideoError] = useState<boolean>(false);
  const [useCors, setUseCors] = useState<boolean>(() => Boolean(videoUrl && /^https?:\/\//i.test(videoUrl)));
  const [frameMap, setFrameMap] = useState<SmartVideoFrameMap | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const scanLockedRef = React.useRef<boolean>(false);
  const lastScanTimeRef = React.useRef<number>(0);

  useEffect(() => {
    setVideoError(false);
    setIsPlaying(false);
    setUseCors(Boolean(videoUrl && /^https?:\/\//i.test(videoUrl)));
    setFrameMap(null);
    scanLockedRef.current = false;
    lastScanTimeRef.current = 0;
  }, [videoUrl]);

  const applySmartFrameScan = React.useCallback((el: HTMLVideoElement, force = false) => {
    const natW = el.videoWidth;
    const natH = el.videoHeight;
    if (!natW || !natH) return;

    // Always establish exact intrinsic aspect ratio immediately before any canvas scan
    setFrameMap((prev) => {
      if (prev && prev.borderDetected && !force) return prev;
      if (prev && prev.naturalWidth === natW && prev.naturalHeight === natH && el.readyState < 2) {
        return prev;
      }
      return {
        naturalWidth: natW,
        naturalHeight: natH,
        crop: prev?.crop || ZERO_CROP,
        activeAspectRatio: prev
          ? (natW * (1 - prev.crop.left - prev.crop.right)) / Math.max(1, natH * (1 - prev.crop.top - prev.crop.bottom))
          : natW / natH,
        borderDetected: prev?.borderDetected || false
      };
    });

    if (scanLockedRef.current && !force) return;
    const detected = detectVideoContentBounds(el);
    if (!detected) return;

    const hasMeaningfulCrop =
      detected.left > 0 || detected.right > 0 || detected.top > 0 || detected.bottom > 0;
    const visibleW = Math.max(0.35, 1 - detected.left - detected.right);
    const visibleH = Math.max(0.35, 1 - detected.top - detected.bottom);
    const nextRatio = (natW * visibleW) / (natH * visibleH);

    // Lock crop once we detect valid non-black active content so the frame stays rock-steady during playback
    scanLockedRef.current = true;
    setFrameMap({
      naturalWidth: natW,
      naturalHeight: natH,
      crop: hasMeaningfulCrop ? detected : ZERO_CROP,
      activeAspectRatio: nextRatio,
      borderDetected: hasMeaningfulCrop
    });
  }, []);

  const handleTogglePlay = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const el = videoRef.current;
    if (!el || videoError) return;
    if (el.paused) {
      el.muted = false;
      el.volume = 1;
      el.play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch((err) => {
          console.warn('Playback notice:', err);
          // Fallback only if browser policy still blocks unmuted playback
          el.muted = true;
          el.play()
            .then(() => setIsPlaying(true))
            .catch(() => {});
        });
    } else {
      el.pause();
      el.muted = true;
      setIsPlaying(false);
    }
  };

  // If neither photo nor video is provided
  if (!hasImage && !hasVideo) {
    return null;
  }

  const isFacebookReel = Boolean(
    parsedVideo?.platform === 'facebook' &&
      videoUrl &&
      /facebook\.com\/(?:reel\/|share\/r\/)/i.test(videoUrl)
  );
  const isYouTubeShort = Boolean(
    youTubeId && videoUrl && /youtube\.com\/shorts\//i.test(videoUrl)
  );
  const isGenericIframe = parsedVideo?.platform === 'generic_iframe';

  const rawDirectRatio = frameMap?.activeAspectRatio;
  const activeDirectRatio =
    typeof rawDirectRatio === 'number' && Number.isFinite(rawDirectRatio) && rawDirectRatio > 0.1
      ? Math.min(4, Math.max(0.25, rawDirectRatio))
      : 16 / 9;
  const activeCrop = frameMap?.crop || ZERO_CROP;
  const visibleWFrac = Math.max(0.35, 1 - activeCrop.left - activeCrop.right);
  const visibleHFrac = Math.max(0.35, 1 - activeCrop.top - activeCrop.bottom);
  const maxDirectHeightPx = compact ? 460 : 580;
  const maxDirectWidthPx = Math.max(200, Math.min(1200, Math.round(maxDirectHeightPx * activeDirectRatio)));

  return (
    <div
      className={`relative w-full overflow-hidden flex items-center justify-center group ${
        activeMedia === 'video' && isDirectVideo
          ? 'bg-transparent'
          : 'rounded-xl bg-black'
      } ${className}`}
    >
      {/* 1. INSTAGRAM REEL / POST MEDIA PLAYER - Inline native MP4 (via Graph API) or strictly non-redirecting iframe */}
      {activeMedia === 'video' && instagramData && (
        <InstagramReelPlayer
          type={instagramData.type}
          id={instagramData.id}
          title={title}
          posterUrl={undefined}
          compact={compact}
        />
      )}

      {/* 2. YOUTUBE VIDEO PLAYER (Full-width responsive framing across Shorts & 16:9) */}
      {activeMedia === 'video' && youTubeId && !instagramData && (
        <div
          className={`relative w-full bg-black overflow-hidden ${
            isYouTubeShort
              ? 'aspect-[9/16] sm:max-w-[420px] max-h-[600px] mx-auto'
              : compact
                ? 'aspect-video min-h-[240px] sm:min-h-[300px]'
                : 'aspect-video min-h-[280px] sm:min-h-[400px]'
          }`}
        >
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${youTubeId}?rel=0&modestbranding=1&playsinline=1`}
            className="absolute inset-0 w-full h-full block border-0"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            title={title}
          />
        </div>
      )}

      {/* 2.5 VIMEO VIDEO PLAYER */}
      {activeMedia === 'video' && vimeoId && !instagramData && !youTubeId && (
        <div
          className={`relative w-full bg-black overflow-hidden ${
            compact
              ? 'aspect-video min-h-[240px] sm:min-h-[300px]'
              : 'aspect-video min-h-[280px] sm:min-h-[400px]'
          }`}
        >
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}?autoplay=0&title=0&byline=0`}
            className="absolute inset-0 w-full h-full block border-0"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            title={title}
          />
        </div>
      )}

      {/* 2.75 UNIVERSAL EMBEDDED PLATFORM PLAYER (Dailymotion, Loom, Streamable, Google Drive, Facebook, Generic HTTPS) */}
      {activeMedia === 'video' && isIframeEmbed && parsedVideo?.embedUrl && (
        <div
          className={`relative w-full bg-black overflow-hidden ${
            isFacebookReel
              ? 'aspect-[9/16] sm:max-w-[420px] max-h-[600px] mx-auto'
              : isGenericIframe
                ? compact
                  ? 'aspect-[4/3] sm:aspect-video min-h-[300px] sm:min-h-[380px]'
                  : 'aspect-[4/3] sm:aspect-video min-h-[340px] sm:min-h-[460px]'
                : compact
                  ? 'aspect-video min-h-[240px] sm:min-h-[300px]'
                  : 'aspect-video min-h-[280px] sm:min-h-[400px]'
          }`}
        >
          <iframe
            src={parsedVideo.embedUrl}
            className="absolute inset-0 w-full h-full block border-0 bg-black"
            scrolling="no"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            title={`${title} - ${parsedVideo.label}`}
          />
        </div>
      )}

      {/* 3. DIRECT UPLOADED MP4 / WEBM VIDEO PLAYER - Smart Border & Exact Aspect Mapping */}
      {activeMedia === 'video' && isDirectVideo && (
        <div
          onClick={handleTogglePlay}
          style={{
            aspectRatio: `${activeDirectRatio}`,
            width: '100%',
            maxWidth: `${maxDirectWidthPx}px`
          }}
          className="relative mx-auto rounded-lg sm:rounded-xl border border-neutral-800/80 bg-black cursor-pointer overflow-hidden shadow-lg"
        >
          <video
            ref={videoRef}
            src={
              videoUrl && !videoUrl.startsWith('blob:') && !videoUrl.startsWith('data:') && !imageUrl && !videoUrl.includes('#')
                ? `${videoUrl}#t=0.001`
                : videoUrl
            }
            poster={imageUrl}
            crossOrigin={useCors ? 'anonymous' : undefined}
            preload="metadata"
            playsInline
            loop
            onLoadedMetadata={(e) => {
              applySmartFrameScan(e.currentTarget);
            }}
            onLoadedData={(e) => {
              applySmartFrameScan(e.currentTarget);
            }}
            onSeeked={(e) => {
              if (!scanLockedRef.current) applySmartFrameScan(e.currentTarget);
            }}
            onTimeUpdate={(e) => {
              if (scanLockedRef.current) return;
              const now = performance.now();
              if (now - lastScanTimeRef.current > 450 && e.currentTarget.currentTime >= 0.25) {
                lastScanTimeRef.current = now;
                applySmartFrameScan(e.currentTarget);
              }
            }}
            onPlay={(e) => {
              setVideoError(false);
              setIsPlaying(true);
              if (!scanLockedRef.current) applySmartFrameScan(e.currentTarget);
            }}
            onPause={() => {
              if (videoRef.current) videoRef.current.muted = true;
              setIsPlaying(false);
            }}
            onError={() => {
              // If an external host rejects CORS, retry cleanly without crossOrigin before showing an error
              if (useCors) {
                setUseCors(false);
                return;
              }
              setVideoError(true);
              setIsPlaying(false);
            }}
            style={
              frameMap?.borderDetected
                ? {
                    position: 'absolute',
                    width: `${100 / visibleWFrac}%`,
                    height: `${100 / visibleHFrac}%`,
                    left: `${-(activeCrop.left / visibleWFrac) * 100}%`,
                    top: `${-(activeCrop.top / visibleHFrac) * 100}%`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    objectFit: 'fill'
                  }
                : undefined
            }
            className={frameMap?.borderDetected ? 'block' : 'absolute inset-0 w-full h-full object-contain block'}
          />

          {videoError ? (
            <div className="absolute inset-0 bg-neutral-950/95 flex flex-col items-center justify-center p-4 text-center gap-2">
              <Film className="w-7 h-7 text-[#e61e2b]" />
              <div className="text-xs font-mono font-semibold text-white">
                Video file could not be loaded
              </div>
              <div className="text-[11px] font-mono text-neutral-400 max-w-[280px]">
                {videoUrl?.startsWith('blob:')
                  ? 'This video is still syncing or was saved as a temporary link. Wait a moment or re-upload in Admin Panel.'
                  : 'Please check the connection and tap Retry.'}
              </div>
              {!videoUrl?.startsWith('blob:') && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setVideoError(false);
                    if (videoRef.current) {
                      videoRef.current.load();
                    }
                  }}
                  className="mt-1 px-3 py-1 rounded-lg bg-[#e61e2b] hover:bg-red-500 text-white text-[10px] font-mono font-bold cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          ) : (
            /* Video Player Overlay Controls: Crisp & disappears while playing unless hovered */
            <div className={`absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 flex items-center justify-center p-3 transition-opacity duration-300 ${
              isPlaying ? 'opacity-0 hover:opacity-100' : 'opacity-100'
            }`}>
              {/* Center Play button when paused */}
              {!isPlaying && (
                <div className="p-3 sm:p-4 rounded-full bg-[#e61e2b]/90 text-white shadow-xl shadow-red-600/40 hover:scale-110 active:scale-95 transition-all">
                  <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-0.5" />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. PHOTO / IMAGE DISPLAY */}
      {activeMedia === 'image' && hasImage && (
        <ImageWithSkeleton
          src={imageUrl!}
          alt={`${title} - Architecture and System Engineering by Bikram Ghosh, Tech Base Axis Kolkata`}
          compact={compact}
        />
      )}
    </div>
  );
};

const ImageWithSkeleton: React.FC<{
  src: string;
  alt: string;
  compact?: boolean;
}> = ({ src, alt, compact }) => {
  return (
    <div 
      className={`relative w-full overflow-hidden bg-neutral-900 ${
        compact ? 'aspect-[16/10]' : 'aspect-video max-h-[460px]'
      }`}
    >
      <img
        src={src}
        alt={alt}
        title={alt}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover group-hover:scale-105 transition-all duration-300 ease-out opacity-100"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-transparent to-transparent opacity-60 pointer-events-none" />
      {/* Subtle Photo Tag */}
      <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded text-[10px] font-mono bg-black/70 text-neutral-300 border border-neutral-700/40 backdrop-blur-sm flex items-center gap-1">
        <ImageIcon className="w-3 h-3 text-neutral-400" />
        <span>Architecture Blueprint</span>
      </div>
    </div>
  );
};

const InstagramReelPlayer: React.FC<{
  type: 'reel' | 'p';
  id: string;
  title: string;
  posterUrl?: string;
  compact?: boolean;
}> = ({ type, id, title, posterUrl, compact }) => {
  const [resolvedMp4, setResolvedMp4] = useState<string | null>(null);
  const [resolvedPoster, setResolvedPoster] = useState<string | undefined>(posterUrl);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    setResolvedMp4(null);
    setResolvedPoster(posterUrl);
    setIsPlaying(false);

    fetch(`/api/instagram-media?id=${encodeURIComponent(id)}`)
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        if (data.thumbnailUrl && !posterUrl) {
          setResolvedPoster(data.thumbnailUrl);
        }
        if (data.playable && typeof data.mp4Url === 'string' && data.mp4Url.startsWith('https://')) {
          setResolvedMp4(data.mp4Url);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [id, posterUrl]);

  const handleTogglePlay = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  // Native inline HTML5 player when official Instagram Graph API returns the MP4 stream
  if (resolvedMp4) {
    return (
      <div
        onClick={handleTogglePlay}
        className={`relative w-full bg-black cursor-pointer overflow-hidden ${
          compact ? 'h-[400px] sm:h-[460px]' : 'h-[440px] sm:h-[540px]'
        }`}
      >
        <video
          ref={videoRef}
          src={resolvedMp4}
          poster={resolvedPoster}
          playsInline
          muted={isMuted}
          loop
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="w-full h-full object-contain bg-black"
        />

        <div
          className={`absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 flex flex-col justify-between p-3 transition-opacity duration-300 ${
            isPlaying ? 'opacity-0 hover:opacity-100' : 'opacity-100'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-red-950/80 text-[#e61e2b] border border-red-600/30 flex items-center gap-1">
              <Film className="w-3 h-3" />
              <span>Media Player</span>
            </span>

            <button
              type="button"
              onClick={handleToggleMute}
              className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-neutral-300 hover:text-white border border-neutral-700/50 transition-colors cursor-pointer"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>

          {!isPlaying && (
            <div className="self-center p-3 sm:p-4 rounded-full bg-[#e61e2b]/90 text-white shadow-xl shadow-red-600/40 hover:scale-110 active:scale-95 transition-all">
              <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-0.5" />
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-300">
            <span className="truncate max-w-[180px] sm:max-w-[260px]">{title}</span>
            <span className="text-[10px] text-neutral-400">
              {isPlaying ? 'Click to Pause' : 'Click to Play'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Fallback: strictly sandboxed Instagram embed iframe — blocks ALL popups & redirects to Instagram web/app.
  // On mobile, crops the bottom footer (Like, Comment, Share, Save, likes count) while keeping the top profile header and video visible.
  return (
    <div
      className={`relative w-full overflow-hidden bg-black ${
        compact ? 'h-[410px] sm:h-[500px]' : 'h-[450px] sm:h-[580px]'
      }`}
    >
      <iframe
        src={`https://www.instagram.com/${type}/${id}/embed/`}
        className="absolute top-0 left-0 w-full h-[calc(100%+124px)] sm:h-full border-0 pointer-events-auto max-w-full"
        allowFullScreen
        scrolling="no"
        referrerPolicy="no-referrer-when-downgrade"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
        title={`${title} - Instagram Reel Player`}
      />
    </div>
  );
};

