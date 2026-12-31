import {
  AlertCircle,
  Captions,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "../types";

interface IntroVideoPlayerProps {
  src: string;
  poster?: string;
  title?: string;
  lang?: Lang;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  showCaptions?: boolean;
  className?: string;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function IntroVideoPlayer({
  src,
  poster,
  title = "Intro video",
  lang = "en",
  autoPlay = false,
  loop = false,
  muted: initialMuted = true,
  showCaptions = true,
  className = "",
}: IntroVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(initialMuted ? 0 : 1);
  const [muted, setMuted] = useState(initialMuted);
  const [speed, setSpeed] = useState<number>(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const pipSupported =
    typeof document !== "undefined" &&
    "pictureInPictureEnabled" in document &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  useEffect(() => {
    setMuted(initialMuted);
    setVolume(initialMuted ? 0 : 1);
    if (videoRef.current) {
      videoRef.current.muted = initialMuted;
    }
  }, [initialMuted]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !showCaptions) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      if (!captionsOn) {
        tr.mode = "disabled";
      } else {
        tr.mode = tr.language === lang ? "showing" : "disabled";
      }
    }
  }, [captionsOn, lang, showCaptions, retryKey]);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (playing && !speedOpen) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, [playing, speedOpen]);

  useEffect(() => {
    if (!playing || speedOpen) {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    } else {
      scheduleHideControls();
    }
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [playing, speedOpen, scheduleHideControls]);

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setErrorMsg(null);
    if (video.paused || video.ended) {
      try {
        await video.play();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not start playback.";
        if (!/interrupted/i.test(msg)) {
          setErrorMsg("Playback was blocked or could not start. Click Retry to play again.");
        }
      }
    } else {
      video.pause();
    }
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + delta));
    if (Number.isFinite(next)) {
      video.currentTime = next;
      setCurrentTime(next);
    }
  }, []);

  const handleSeek = (value: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    setCurrentTime(value);
  };

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      const nextVol = volume > 0 ? volume : 1;
      video.muted = false;
      video.volume = nextVol;
      setMuted(false);
      setVolume(nextVol);
    } else {
      video.muted = true;
      setMuted(true);
    }
  }, [volume]);

  const handleVolumeChange = (nextVol: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = nextVol;
    video.muted = nextVol === 0;
    setVolume(nextVol);
    setMuted(nextVol === 0);
  };

  const handleSpeedChange = (nextSpeed: number) => {
    const video = videoRef.current;
    if (video) video.playbackRate = nextSpeed;
    setSpeed(nextSpeed);
    setSpeedOpen(false);
  };

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      v?.webkitEnterFullscreen?.();
    }
  }, []);

  const togglePiP = async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
        })
      | null;
    if (!video) return;
    try {
      const doc = document as Document & {
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (doc.pictureInPictureElement === video) {
        await doc.exitPictureInPicture?.();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      }
    } catch {
      // ignore PiP denial
    }
  };

  const handleRetry = () => {
    setErrorMsg(null);
    setBuffering(true);
    setCurrentTime(0);
    setRetryKey((k) => k + 1);
  };

  const updateBuffered = () => {
    const video = videoRef.current;
    if (!video || !video.buffered.length) return;
    try {
      setBufferedEnd(video.buffered.end(video.buffered.length - 1));
    } catch {
      // ignore
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key === " " || e.key.toLowerCase() === "k") {
      e.preventDefault();
      void togglePlay();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekBy(-5);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      seekBy(5);
    } else if (e.key.toLowerCase() === "j") {
      e.preventDefault();
      seekBy(-10);
    } else if (e.key.toLowerCase() === "l") {
      e.preventDefault();
      seekBy(10);
    } else if (e.key.toLowerCase() === "m") {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      void toggleFullscreen();
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const streamSrc = retryKey > 0 ? `${src}${src.includes("?") ? "&" : "?"}r=${retryKey}` : src;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label={title}
      onKeyDown={onKeyDown}
      onMouseMove={scheduleHideControls}
      onTouchStart={scheduleHideControls}
      onMouseLeave={() => {
        if (playing && !speedOpen) setControlsVisible(false);
      }}
      className={`group relative aspect-video w-full overflow-hidden rounded-xl bg-[#070d19] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <video
        key={streamSrc}
        ref={videoRef}
        src={streamSrc}
        poster={poster}
        autoPlay={autoPlay}
        loop={loop}
        muted={muted}
        playsInline
        preload="auto"
        onClick={() => {
          setSpeedOpen(false);
          void togglePlay();
        }}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration)) setDuration(v.duration);
          v.playbackRate = speed;
          updateBuffered();
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
          updateBuffered();
        }}
        onProgress={updateBuffered}
        onPlay={() => {
          setPlaying(true);
          setErrorMsg(null);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onPlaying={() => {
          setBuffering(false);
          setErrorMsg(null);
        }}
        onError={() => {
          setBuffering(false);
          setPlaying(false);
          setErrorMsg("Unable to load or decode this video right now. Click Retry to try again.");
        }}
        className="h-full w-full cursor-pointer object-cover"
      >
        {showCaptions && (
          <>
            <track
              kind="captions"
              src="/api/media/captions-en"
              srcLang="en"
              label="English"
              default={lang === "en"}
            />
            <track
              kind="captions"
              src="/api/media/captions-hi"
              srcLang="hi"
              label="हिन्दी"
              default={lang === "hi"}
            />
            <track
              kind="captions"
              src="/api/media/captions-bn"
              srcLang="bn"
              label="বাংলা"
              default={lang === "bn"}
            />
          </>
        )}
      </video>

      {/* Buffering spinner */}
      {buffering && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/65 text-white shadow-lg">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          </div>
        </div>
      )}

      {/* Center Play overlay when paused */}
      {!playing && !buffering && !errorMsg && (
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center bg-black/15 transition-colors hover:bg-black/25 cursor-pointer"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-xl ring-4 ring-white/25 transition-transform hover:scale-105">
            <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />
          </span>
        </button>
      )}

      {/* Error & Retry overlay */}
      {errorMsg && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070d19]/90 px-6 text-center text-white">
          <AlertCircle className="h-8 w-8 text-amber-400" aria-hidden="true" />
          <p className="max-w-sm text-xs leading-relaxed text-slate-200">{errorMsg}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Controls bar */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pb-2.5 pt-8 text-white transition-opacity duration-200 ${
          controlsVisible || !playing || errorMsg ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {/* Scrub / progress bar */}
        <div className="relative mb-2 flex h-4 items-center">
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/40 transition-all"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="relative h-full rounded-full bg-[#3b82f6]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={Math.min(currentTime, duration || 100)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Seek video position"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        {/* Control buttons row */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label={playing ? "Pause" : "Play"}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              title="Back 10s (J)"
              className="hidden h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 sm:flex cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L)"
              className="hidden h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 sm:flex cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? "Unmute" : "Mute"}
                className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="hidden h-1 w-16 cursor-pointer accent-[#3b82f6] sm:block"
              />
            </div>

            <span className="ml-1 font-mono text-[11px] tabular-nums text-white/90">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="relative flex items-center gap-1">
            {showCaptions && (
              <button
                type="button"
                onClick={() => setCaptionsOn((v) => !v)}
                aria-label={captionsOn ? "Turn off captions" : "Turn on captions"}
                aria-pressed={captionsOn}
                title="Captions"
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  captionsOn ? "bg-[#2563EB] text-white" : "hover:bg-white/15 text-white/85"
                }`}
              >
                <Captions className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setSpeedOpen((v) => !v)}
                aria-label="Playback speed"
                aria-expanded={speedOpen}
                className="h-8 rounded-md px-2 text-[11px] font-semibold tabular-nums hover:bg-white/15 cursor-pointer"
              >
                {speed}×
              </button>
              {speedOpen && (
                <div
                  role="menu"
                  className="absolute bottom-9 right-0 z-20 w-20 overflow-hidden rounded-lg border border-white/15 bg-[#0f172a] py-1 shadow-xl"
                >
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="menuitem"
                      onClick={() => handleSpeedChange(s)}
                      className={`block w-full px-3 py-1.5 text-left text-[11px] font-semibold tabular-nums cursor-pointer ${
                        speed === s ? "bg-[#2563EB] text-white" : "text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              )}
            </div>

            {pipSupported && (
              <button
                type="button"
                onClick={() => void togglePiP()}
                aria-label="Picture in Picture"
                title="Picture in Picture"
                className="hidden h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 sm:flex cursor-pointer"
              >
                <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/15 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
