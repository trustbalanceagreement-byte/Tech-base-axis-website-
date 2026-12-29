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

function getAspectClassFromRatio(width: number, height: number): string {
  if (!width || !height) return 'aspect-video';
  const ratio = width / height;
  if (ratio <= 0.65) return 'aspect-[9/16] sm:max-w-[420px] max-h-[600px] mx-auto';
  if (ratio <= 0.88) return 'aspect-[4/5] sm:max-w-[480px] max-h-[580px] mx-auto';
  if (ratio <= 1.15) return 'aspect-square sm:max-w-[560px] max-h-[560px] mx-auto';
  if (ratio <= 1.5) return 'aspect-[4/3]';
  if (ratio <= 2.05) return 'aspect-video';
  return 'aspect-[21/9]';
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

  // Native video player state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [videoError, setVideoError] = useState<boolean>(false);
  const [videoAspectClass, setVideoAspectClass] = useState<string>('aspect-video');
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setVideoError(false);
    setIsPlaying(false);
    setVideoAspectClass('aspect-video');
  }, [videoUrl]);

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

  return (
    <div className={`relative w-full rounded-xl overflow-hidden bg-black flex items-center justify-center group ${className}`}>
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

      {/* 3. DIRECT MP4 / WEBM VIDEO PLAYER - Auto-adapts to intrinsic aspect ratio */}
      {activeMedia === 'video' && isDirectVideo && (
        <div 
          onClick={handleTogglePlay}
          className={`relative w-full bg-black cursor-pointer overflow-hidden flex items-center justify-center ${
            compact ? videoAspectClass : `${videoAspectClass} max-h-[520px]`
          }`}
        >
          <video
            ref={videoRef}
            src={
              videoUrl && !videoUrl.startsWith('blob:') && !videoUrl.startsWith('data:') && !imageUrl && !videoUrl.includes('#')
                ? `${videoUrl}#t=0.001`
                : videoUrl
            }
            poster={imageUrl}
            preload="metadata"
            playsInline
            loop
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (el.videoWidth > 0 && el.videoHeight > 0) {
                setVideoAspectClass(getAspectClassFromRatio(el.videoWidth, el.videoHeight));
              }
            }}
            onPlay={() => {
              setVideoError(false);
              setIsPlaying(true);
            }}
            onPause={() => {
              if (videoRef.current) videoRef.current.muted = true;
              setIsPlaying(false);
            }}
            onError={() => {
              setVideoError(true);
              setIsPlaying(false);
            }}
            className="w-full h-full object-cover"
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

