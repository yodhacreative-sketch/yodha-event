import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, FlipHorizontal, RefreshCw, RotateCw, Sparkles, CheckCircle2, Maximize, Minimize } from "lucide-react";
import { LayoutConfig, PartyConfig, PhotoBox, ThemeMode, WeddingConfig, WeddingFramePreset } from "../types";
import { soundFx } from "../lib/audio";
import { calculateTargetPhotoRatio, getDefaultBoxesForLayout, getBoxShotIndex } from "../lib/frameLayouts";

interface ShootScreenProps {
  layout: LayoutConfig;
  filterCss: string;
  countdownDuration: number;
  mirrorCamera: boolean;
  selectedCameraId?: string;
  cameraRotation?: 0 | 90 | 180 | 270;
  onChangeCameraRotation?: (r: 0 | 90 | 180 | 270) => void;
  preset: WeddingFramePreset;
  customOverlayUrl?: string;
  photoBoxes?: PhotoBox[];
  weddingConfig: WeddingConfig;
  partyConfig?: PartyConfig;
  themeMode?: ThemeMode;
  onPhotosCaptured: (photos: string[]) => void;
  onBack: () => void;
}

export const ShootScreen: React.FC<ShootScreenProps> = ({
  layout,
  filterCss,
  countdownDuration,
  mirrorCamera: initialMirror,
  selectedCameraId,
  cameraRotation = 0,
  onChangeCameraRotation,
  preset,
  customOverlayUrl,
  photoBoxes,
  weddingConfig,
  partyConfig,
  themeMode = "wedding",
  onPhotosCaptured,
  onBack,
}) => {
  const isParty = themeMode === "party";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mirror, setMirror] = useState(initialMirror);
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [currentShotIndex, setCurrentShotIndex] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isShooting, setIsShooting] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [frameNaturalRatio, setFrameNaturalRatio] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Monitor fullscreen state
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    soundFx.playChime();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Measure custom overlay aspect ratio if present
  useEffect(() => {
    if (!customOverlayUrl) {
      setFrameNaturalRatio(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        setFrameNaturalRatio(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = customOverlayUrl;
    if (img.complete && img.naturalWidth) {
      setFrameNaturalRatio(img.naturalWidth / img.naturalHeight);
    }
  }, [customOverlayUrl]);

  // Frame aspect ratio (default 1/2.8 for 1-col strip, 2/3 for standard 4R/postcard)
  const effectiveFrameRatio = frameNaturalRatio || (layout.cols === 1 ? 1 / 2.8 : 2 / 3);

  // Identify active photo boxes
  const activeBoxes = useMemo(() => {
    return photoBoxes && photoBoxes.length > 0 ? photoBoxes : getDefaultBoxesForLayout(layout.id);
  }, [photoBoxes, layout.id]);

  const currentTargetBox = useMemo(() => {
    return (
      activeBoxes.find((_, idx) => getBoxShotIndex(idx, activeBoxes, layout) === Math.max(0, currentShotIndex - 1)) ||
      activeBoxes[Math.min(Math.max(0, currentShotIndex - 1), activeBoxes.length - 1)] ||
      activeBoxes[0]
    );
  }, [activeBoxes, layout, currentShotIndex]);

  // Viewfinder and capture aspect ratio (width / height)
  const targetPhotoRatio = useMemo(() => {
    return calculateTargetPhotoRatio(currentTargetBox, effectiveFrameRatio, layout.aspectRatio);
  }, [currentTargetBox, effectiveFrameRatio, layout.aspectRatio]);

  // Initialize camera stream
  useEffect(() => {
    let active = true;

    async function initCamera() {
      try {
        setCameraError(null);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
        }

        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            deviceId: selectedCameraId ? { exact: selectedCameraId } : undefined,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            facingMode: "user",
          },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        console.error("Camera access error:", err);
        setCameraError("Kamera tidak dapat diakses. Mohon periksa izin webcam atau koneksi kamera.");
      }
    }

    initCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [selectedCameraId]);

  // Capture single frame from video cropped to match the exact viewfinder & photo hole ratio
  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return null;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const isRot90or270 = cameraRotation === 90 || cameraRotation === 270;

    // Effective dimensions taking rotation into account
    const effW = isRot90or270 ? vh : vw;
    const effH = isRot90or270 ? vw : vh;
    const effRatio = effW / effH;

    let cropEffW = effW;
    let cropEffH = effH;

    if (effRatio > targetPhotoRatio) {
      cropEffW = effH * targetPhotoRatio;
    } else {
      cropEffH = effW / targetPhotoRatio;
    }

    const cropSrcW = isRot90or270 ? cropEffH : cropEffW;
    const cropSrcH = isRot90or270 ? cropEffW : cropEffH;
    const cropX = (vw - cropSrcW) / 2;
    const cropY = (vh - cropSrcH) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cropEffW);
    canvas.height = Math.round(cropEffH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    if (mirror) {
      ctx.scale(-1, 1);
    }
    if (cameraRotation !== 0) {
      ctx.rotate((cameraRotation * Math.PI) / 180);
    }
    ctx.drawImage(
      video,
      cropX,
      cropY,
      cropSrcW,
      cropSrcH,
      -cropSrcW / 2,
      -cropSrcH / 2,
      cropSrcW,
      cropSrcH
    );
    ctx.restore();

    return canvas.toDataURL("image/jpeg", 0.98);
  }, [mirror, targetPhotoRatio, cameraRotation]);

  // Trigger Flash effect and Shutter sound
  const triggerShutterFlash = useCallback(() => {
    setIsFlashing(true);
    soundFx.playShutter();
    setTimeout(() => {
      setIsFlashing(false);
    }, 400);
  }, []);

  // Run full multi-shot sequence
  const startShootSequence = useCallback(async () => {
    if (isShooting) return;
    setIsShooting(true);
    setCapturedPhotos([]);
    setCurrentShotIndex(0);

    const photos: string[] = [];

    for (let i = 0; i < layout.totalPhotos; i++) {
      setCurrentShotIndex(i + 1);

      // Countdown loop (e.g. 3, 2, 1)
      for (let sec = countdownDuration; sec > 0; sec--) {
        setCountdown(sec);
        soundFx.playCountdown(sec);
        await new Promise((res) => setTimeout(res, 1000));
      }

      setCountdown(null);

      // Flash & Capture
      triggerShutterFlash();
      const photoData = captureFrame();
      if (photoData) {
        photos.push(photoData);
        setCapturedPhotos([...photos]);
      }

      // Rest interval between shots if not last shot
      if (i < layout.totalPhotos - 1) {
        await new Promise((res) => setTimeout(res, 1500));
      }
    }

    setIsShooting(false);
    soundFx.playFanfare();
    onPhotosCaptured(photos);
  }, [
    isShooting,
    layout.totalPhotos,
    countdownDuration,
    triggerShutterFlash,
    captureFrame,
    onPhotosCaptured,
  ]);

  // Spacebar to trigger shoot
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isShooting && !cameraError) {
        e.preventDefault();
        startShootSequence();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isShooting, cameraError, startShootSequence]);

  // Render Frame Mockup inside PRATINJAU card
  const renderFrameReview = () => {
    if (customOverlayUrl) {
      return (
        <div className="relative w-full h-full flex items-center justify-center select-none overflow-hidden">
          {/* Photo Boxes beneath custom overlay */}
          <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
            {activeBoxes.map((box, slotIdx) => {
              const shotIdx = getBoxShotIndex(slotIdx, activeBoxes, layout);
              const shotPhoto = capturedPhotos[shotIdx];
              const isCurrentTarget = shotIdx === currentShotIndex - 1 && isShooting;

              return (
                <div
                  key={box.id || slotIdx}
                  className={`absolute rounded overflow-hidden flex items-center justify-center transition-all ${
                    shotPhoto
                      ? "bg-black"
                      : isCurrentTarget
                      ? "bg-emerald-400/30 border-2 border-emerald-400 animate-pulse z-10"
                      : "bg-stone-800/80 border border-stone-700"
                  }`}
                  style={{
                    left: `${box.x}%`,
                    top: `${box.y}%`,
                    width: `${box.w}%`,
                    height: `${box.h}%`,
                  }}
                >
                  {shotPhoto ? (
                    <div className="w-full h-full relative">
                      <img
                        src={shotPhoto}
                        alt={`Shot ${shotIdx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-0.5 right-0.5 bg-black/60 rounded-full p-0.5">
                        <CheckCircle2 size={8} className="text-emerald-400" />
                      </div>
                    </div>
                  ) : isCurrentTarget ? (
                    <div className="flex flex-col items-center gap-0.5 text-emerald-300">
                      <Camera size={10} className="animate-bounce text-emerald-400" />
                    </div>
                  ) : (
                    <span className="text-[7px] font-mono font-bold text-stone-400">
                      #{shotIdx + 1}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Custom Overlay Image sits on top */}
          <img
            src={customOverlayUrl}
            alt="Bingkai Kustom"
            className="h-full w-auto max-h-full block pointer-events-none z-20 drop-shadow select-none"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setFrameNaturalRatio(img.naturalWidth / img.naturalHeight);
              }
            }}
          />
        </div>
      );
    }

    // Built-in preset frame mockup
    return (
      <div
        className="w-full h-full relative flex flex-col items-center justify-between p-1 select-none"
        style={{
          background: preset.bgColor,
          borderColor: preset.borderColor,
        }}
      >
        <div
          className="absolute inset-0.5 border rounded pointer-events-none opacity-25"
          style={{ borderColor: preset.borderColor }}
        />

        {/* Header */}
        <div className="text-center z-10 pt-0.5">
          <div
            className="text-[5px] tracking-[0.2em] font-cinzel uppercase"
            style={{ color: preset.secondaryTextColor }}
          >
            {isParty ? (partyConfig?.title || "RAICAB BANJAR V") : "THE WEDDING OF"}
          </div>
          <div
            className="font-script text-[10px] leading-tight"
            style={{ color: preset.textColor }}
          >
            {isParty ? (partyConfig?.subtitle || "KWARTIR CABANG BANJARNEGARA") : `${weddingConfig.brideName} & ${weddingConfig.groomName}`}
          </div>
        </div>

        {/* Photo Boxes */}
        <div
          className="w-full px-0.5 flex-1 min-h-0 z-10 my-0.5 grid gap-0.5 items-center justify-center"
          style={{
            gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: layout.totalBoxes || (layout.rows * layout.cols) }).map((_, slotIdx) => {
            const shotIdx = getBoxShotIndex(slotIdx, [], layout);
            const shotPhoto = capturedPhotos[shotIdx];
            const isCurrentTarget = shotIdx === currentShotIndex - 1 && isShooting;

            return (
              <div
                key={slotIdx}
                className={`w-full h-full rounded overflow-hidden relative border transition-all flex items-center justify-center min-h-0 ${
                  shotPhoto
                    ? "border-emerald-400/60 shadow-sm"
                    : isCurrentTarget
                    ? "border-emerald-400 border-2 bg-emerald-400/15 shadow animate-pulse"
                    : "border-white/15 bg-white/5 opacity-70"
                }`}
                style={{
                  borderColor: isCurrentTarget ? undefined : preset.borderColor,
                }}
              >
                {shotPhoto ? (
                  <div className="w-full h-full relative">
                    <img
                      src={shotPhoto}
                      alt={`Shot ${shotIdx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-0.5 right-0.5 bg-black/60 rounded-full p-0.5">
                      <CheckCircle2 size={8} className="text-emerald-400" />
                    </div>
                  </div>
                ) : isCurrentTarget ? (
                  <Camera size={10} className="animate-bounce text-emerald-300" />
                ) : (
                  <span
                    className="text-[6px] font-mono opacity-50"
                    style={{ color: preset.secondaryTextColor }}
                  >
                    #{shotIdx + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className="text-[5px] font-sans tracking-wider z-10 pb-0.5"
          style={{ color: preset.secondaryTextColor }}
        >
          {isParty ? (partyConfig?.eventDate || "16 - 18 Oktober 2026") : weddingConfig.weddingDate}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between overflow-hidden select-none">
      {/* Shutter Flash Overlay */}
      {isFlashing && <div className="camera-flash" />}

      {/* ================= 1. TRUE FULLSCREEN EDGE-TO-EDGE CAMERA ================= */}
      <div className="absolute inset-0 w-full h-full overflow-hidden flex items-center justify-center bg-black">
        {cameraError ? (
          <div className="text-center p-6 max-w-md z-30">
            <Camera size={48} className="text-rose-400 mx-auto mb-3 opacity-60" />
            <h3 className="font-serif text-lg text-rose-200 mb-1">Kamera Bermasalah</h3>
            <p className="text-xs text-stone-400 mb-4">{cameraError}</p>
            <button
              onClick={() => window.location.reload()}
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white px-4 py-2 rounded-full text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw size={14} /> Muat Ulang Halaman
            </button>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover transition-transform duration-300"
            style={{
              filter: filterCss,
              transform: `${mirror ? "scaleX(-1)" : ""} ${cameraRotation ? `rotate(${cameraRotation}deg)` : ""}`.trim() || undefined,
              ...(cameraRotation === 90 || cameraRotation === 270
                ? {
                    position: "absolute",
                    width: "180%",
                    height: "180%",
                    objectFit: "cover",
                  }
                : {}),
            }}
          />
        )}
      </div>

      {/* Top & Bottom Vignette Gradients for clear text legibility */}
      <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-black/70 via-black/30 to-transparent pointer-events-none z-10" />
      <div className="absolute bottom-0 inset-x-0 h-36 bg-gradient-to-t from-black/75 via-black/35 to-transparent pointer-events-none z-10" />

      {/* Main Countdown Big Overlay */}
      {countdown !== null && (
        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex flex-col items-center justify-center z-40 pointer-events-none">
          <div
            className="w-32 h-32 sm:w-40 sm:h-40 rounded-full border-4 border-emerald-400 bg-black/80 shadow-[0_0_60px_rgba(16,185,129,0.8)] flex items-center justify-center animate-[ping_1s_cubic-bezier(0,0,0.2,1)_infinite]"
          >
            <span className="font-mono text-6xl sm:text-7xl font-extrabold text-emerald-300">
              {countdown}
            </span>
          </div>
          <span className="mt-4 font-mono font-bold text-2xl sm:text-3xl text-white drop-shadow tracking-wider uppercase">
            Senyum!
          </span>
        </div>
      )}

      {/* ================= 2. TOP OVERLAY ROW ================= */}
      <div className="relative z-20 flex items-start justify-between p-3 sm:p-5 w-full pointer-events-auto">
        {/* Top-Left: LIVE Badge, Fullscreen Toggle, and Shot Status */}
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-2">
            {/* ● LIVE */}
            <div className="bg-black/65 backdrop-blur-md border border-white/20 text-white px-2.5 py-1 rounded-md text-[10px] sm:text-xs font-mono font-extrabold flex items-center gap-1.5 shadow">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>LIVE</span>
            </div>

            {/* KELUAR PENUH / LAYAR PENUH */}
            <button
              onClick={toggleFullscreen}
              className="bg-black/65 backdrop-blur-md border border-white/20 hover:bg-black/85 text-white px-2.5 py-1 rounded-md text-[10px] sm:text-xs font-mono font-bold flex items-center gap-1.5 shadow cursor-pointer transition-all active:scale-95"
            >
              {isFullscreen ? <Minimize size={12} /> : <Maximize size={12} />}
              <span>{isFullscreen ? "KELUAR PENUH" : "LAYAR PENUH"}</span>
            </button>
          </div>

          {/* 0/X foto • Tekan Jepret! */}
          <div className="bg-black/65 backdrop-blur-md border border-white/20 text-white px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-mono font-semibold shadow">
            {capturedPhotos.length}/{layout.totalPhotos} foto • {isShooting ? `Mengambil Foto #${currentShotIndex}...` : "Tekan Jepret!"}
          </div>
        </div>

        {/* Top-Right: PRATINJAU CARD (Matching Reference Image) */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="bg-black/80 backdrop-blur-md border-2 border-white/20 rounded-xl shadow-2xl p-2 w-[115px] sm:w-[135px] md:w-[145px] flex flex-col items-center">
            {/* Header: PRATINJAU */}
            <div className="text-[10px] font-mono font-extrabold text-white tracking-widest uppercase mb-1.5 text-center">
              PRATINJAU
            </div>

            {/* Frame Strip Mockup */}
            <div
              className="w-full rounded-md overflow-hidden border border-white/20 bg-stone-900 shadow relative flex items-center justify-center"
              style={{
                aspectRatio: `${effectiveFrameRatio}`,
              }}
            >
              {renderFrameReview()}
            </div>

            {/* Dot Progress Indicators */}
            <div className="flex items-center gap-1.5 mt-2">
              {Array.from({ length: layout.totalPhotos }).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full transition-all ${
                    i < capturedPhotos.length
                      ? "bg-emerald-400 scale-125"
                      : i === currentShotIndex - 1 && isShooting
                      ? "bg-amber-400 animate-ping"
                      : "bg-white/30"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Camera Rotation & Mirror Quick Buttons */}
          <div className="flex items-center gap-1.5">
            {onChangeCameraRotation && (
              <button
                onClick={() => {
                  soundFx.playChime();
                  const next = (
                    cameraRotation === 0 ? 90 : cameraRotation === 90 ? 180 : cameraRotation === 180 ? 270 : 0
                  ) as 0 | 90 | 180 | 270;
                  onChangeCameraRotation(next);
                }}
                className="bg-black/65 backdrop-blur-md border border-white/20 hover:bg-black/85 text-white px-2 py-0.5 rounded text-[10px] flex items-center gap-1 shadow cursor-pointer font-mono"
                title="Putar Kamera"
              >
                <RotateCw size={10} />
                <span>{cameraRotation}°</span>
              </button>
            )}
            <button
              onClick={() => {
                soundFx.playChime();
                setMirror(!mirror);
              }}
              className="bg-black/65 backdrop-blur-md border border-white/20 hover:bg-black/85 text-white px-2 py-0.5 rounded text-[10px] flex items-center gap-1 shadow cursor-pointer font-mono"
              title="Cermin / Flip Kamera"
            >
              <FlipHorizontal size={11} />
              <span>{mirror ? "MIRROR" : "NORMAL"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= 3. BOTTOM OVERLAY ROW ================= */}
      <div className="relative z-20 flex items-center justify-between p-3 sm:p-6 w-full pointer-events-auto">
        {/* Bottom-Left: ◀ KEMBALI Button */}
        <button
          onClick={() => {
            soundFx.playChime();
            onBack();
          }}
          disabled={isShooting}
          className="bg-sky-200/90 hover:bg-sky-100 text-stone-900 border-2 border-stone-800 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-md font-mono font-bold text-xs sm:text-sm uppercase tracking-wider shadow-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-transform hover:scale-105 active:scale-95"
        >
          <span>◀</span>
          <span>KEMBALI</span>
        </button>

        {/* Bottom-Center: Big White Circular Shutter Button */}
        <div className="absolute left-1/2 -translate-x-1/2 bottom-3 sm:bottom-5">
          <button
            onClick={() => {
              soundFx.playChime();
              startShootSequence();
            }}
            disabled={isShooting || !!cameraError}
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white hover:bg-stone-100 active:scale-90 border-4 border-stone-300 shadow-[0_0_30px_rgba(255,255,255,0.7)] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-all duration-150 group"
            title="Ambil Foto (Space)"
          >
            <div className="w-12 h-12 sm:w-15 sm:h-15 rounded-full border-2 border-stone-400 flex items-center justify-center">
              {isShooting ? (
                <Sparkles size={24} className="text-stone-800 animate-spin" />
              ) : (
                <Camera size={26} className="text-stone-800 group-hover:scale-110 transition-transform" />
              )}
            </div>
          </button>
        </div>

        {/* Bottom-Right: 0/X FOTO Counter */}
        <div className="text-right text-white drop-shadow font-mono font-bold text-xs sm:text-sm">
          <div className="text-sm sm:text-base">{capturedPhotos.length}/{layout.totalPhotos}</div>
          <div className="text-[9px] sm:text-[10px] tracking-widest text-white/80 uppercase">FOTO</div>
        </div>
      </div>
    </div>
  );
};
