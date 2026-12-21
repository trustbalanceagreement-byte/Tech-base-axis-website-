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

  // 8. Facebook Reel / Watch / Video
  if (/(?:facebook\.com\/(?:reel\/|watch|.*\/videos\/)|fb\.watch\/)/i.test(trimmed)) {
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

export const ProjectMediaPlayer: React.FC<ProjectMediaPlayerProps> = ({
  imageUrl,
  videoUrl,
  title = 'Project Media',
  compact = false,
  className = ''
}) => {
  const hasImage = Boolean(imageUrl && imageUrl.trim().length > 0);
  const hasVideo = Boolean(videoUrl && videoUrl.trim().length > 0);

  // If both exist, default to video; if only one exists, pick that
  const [activeMedia, setActiveMedia] = useState<'video' | 'image'>(
    hasVideo ? 'video' : 'image'
  );

  // Sync activeMedia state whenever props change so it never glitches
  React.useEffect(() => {
    if (hasVideo && !hasImage) {
      setActiveMedia('video');
    } else if (hasImage && !hasVideo) {
      setActiveMedia('image');
    } else if (hasVideo && hasImage) {
      // keep current selection if valid, otherwise prefer video
      setActiveMedia((prev) => (prev ? prev : 'video'));
    }
  }, [hasVideo, hasImage, videoUrl, imageUrl]);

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
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  const handleTogglePlay = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().then(() => {
        setIsPlaying(true);
      }).catch((err) => {
        console.warn('Playback notice:', err);
      });
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsMuted(videoRef.current.muted);
  };

  // If neither photo nor video is provided
  if (!hasImage && !hasVideo) {
    return null;
  }

  return (
    <div className={`relative w-full rounded-xl overflow-hidden bg-neutral-950 border border-neutral-800/80 group ${className}`}>
      {/* Media Type Switcher (if both image and video are provided) */}
      {hasImage && hasVideo && (
        <div className="absolute top-2.5 left-2.5 z-30 flex items-center bg-black/80 backdrop-blur-md rounded-lg p-0.5 border border-white/10 shadow-lg">
          <button
            type="button"
            onClick={() => setActiveMedia('video')}
            className={`px-2 sm:px-2.5 py-1 rounded-md text-[10px] font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeMedia === 'video'
                ? 'bg-[#e61e2b] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            {instagramData ? (
              <>
                <Instagram className="w-3 h-3 text-pink-400" />
                <span>Reel</span>
              </>
            ) : (
              <>
                <Video className="w-3 h-3" />
                <span>Video</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveMedia('image')}
            className={`px-2 sm:px-2.5 py-1 rounded-md text-[10px] font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeMedia === 'image'
                ? 'bg-[#e61e2b] text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3 h-3" />
            <span>Photo</span>
          </button>
        </div>
      )}

      {/* 1. INSTAGRAM REEL / POST MEDIA PLAYER - Inline native MP4 (via Graph API) or strictly non-redirecting iframe */}
      {activeMedia === 'video' && instagramData && (
        <InstagramReelPlayer
          type={instagramData.type}
          id={instagramData.id}
          title={title}
          posterUrl={imageUrl}
          compact={compact}
        />
      )}

      {/* 2. YOUTUBE VIDEO PLAYER */}
      {activeMedia === 'video' && youTubeId && !instagramData && (
        <div className="relative w-full aspect-video bg-black">
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/80 backdrop-blur-md border border-red-600/30 text-[10px] font-mono text-red-400 pointer-events-none">
            <Youtube className="w-3 h-3" />
            <span>YouTube HD</span>
          </div>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${youTubeId}?rel=0&modestbranding=1&playsinline=1`}
            className="w-full h-full border-0 rounded-xl"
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
        <div className="relative w-full aspect-video bg-black">
          <iframe
            src={`https://player.vimeo.com/video/${vimeoId}?autoplay=0&title=0&byline=0`}
            className="w-full h-full border-0 rounded-xl"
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
            parsedVideo.platform === 'facebook'
              ? compact
                ? 'h-[400px] sm:h-[460px]'
                : 'h-[440px] sm:h-[540px]'
              : 'aspect-video'
          }`}
        >
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/80 backdrop-blur-md border border-neutral-700/60 text-[10px] font-mono text-neutral-200 pointer-events-none">
            <Film className="w-3 h-3 text-[#e61e2b]" />
            <span>{parsedVideo.label}</span>
          </div>
          <iframe
            src={parsedVideo.embedUrl}
            className="w-full h-full border-0 rounded-xl bg-black"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            title={`${title} - ${parsedVideo.label}`}
          />
        </div>
      )}

      {/* 3. DIRECT MP4 / WEBM VIDEO PLAYER - Smooth Controls & Mobile Glitch Free */}
      {activeMedia === 'video' && isDirectVideo && (
        <div 
          onClick={handleTogglePlay}
          className={`relative w-full bg-black cursor-pointer overflow-hidden ${
            compact ? 'aspect-video' : 'aspect-video max-h-[460px]'
          }`}
        >
          <video
            ref={videoRef}
            src={videoUrl}
            poster={imageUrl}
            playsInline
            muted={isMuted}
            loop
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            className="w-full h-full object-cover"
          />

          {/* Video Player Overlay Controls: Crisp & disappears while playing unless hovered */}
          <div className={`absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 flex flex-col justify-between p-3 transition-opacity duration-300 ${
            isPlaying ? 'opacity-0 hover:opacity-100' : 'opacity-100'
          }`}>
            {/* Top Badge */}
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-red-950/80 text-[#e61e2b] border border-red-600/30 flex items-center gap-1">
                <Film className="w-3 h-3" />
                <span>Media Player</span>
              </span>

              <button
                type="button"
                onClick={handleToggleMute}
                className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-neutral-300 hover:text-white border border-neutral-700/50 transition-colors"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Center Play/Pause button when paused */}
            {!isPlaying && (
              <div className="self-center p-3 sm:p-4 rounded-full bg-[#e61e2b]/90 text-white shadow-xl shadow-red-600/40 hover:scale-110 active:scale-95 transition-all">
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-0.5" />
              </div>
            )}

            {/* Bottom Status bar */}
            <div className="flex items-center justify-between text-[11px] font-mono text-neutral-300">
              <span className="truncate max-w-[180px] sm:max-w-[260px]">{title}</span>
              <span className="text-[10px] text-neutral-400">
                {isPlaying ? 'Click to Pause' : 'Click to Play'}
              </span>
            </div>
          </div>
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

  // Fallback: strictly sandboxed Instagram embed iframe — blocks ALL popups & redirects to Instagram web/app
  return (
    <div
      className={`relative w-full overflow-hidden flex items-center justify-center bg-black ${
        compact ? 'h-[400px] sm:h-[460px]' : 'h-[440px] sm:h-[540px]'
      }`}
    >
      <iframe
        src={`https://www.instagram.com/${type}/${id}/embed/`}
        className="w-full h-full border-0 pointer-events-auto max-w-full"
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

