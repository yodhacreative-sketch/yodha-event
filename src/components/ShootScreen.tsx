import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, FlipHorizontal, RefreshCw, RotateCw, Sparkles, CheckCircle2, ArrowLeft, Repeat } from "lucide-react";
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

  // View mode: "frame_main" (Frame is full in center, camera is in top-right PiP)
  // or "camera_main" (Camera is full in center, frame is in top-right PiP)
  const [viewMode, setViewMode] = useState<"frame_main" | "camera_main">(() => {
    try {
      const saved = localStorage.getItem("photobooth_shoot_view_mode");
      if (saved === "camera_main" || saved === "frame_main") return saved;
    } catch (_) {}
    return "frame_main"; // Default: Frame full in center with small review in top-right
  });

  const [mirror, setMirror] = useState(initialMirror);
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [currentShotIndex, setCurrentShotIndex] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isShooting, setIsShooting] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [frameNaturalRatio, setFrameNaturalRatio] = useState<number | null>(null);

  // Toggle view between frame full and camera full
  const toggleViewMode = useCallback(() => {
    soundFx.playChime();
    setViewMode((prev) => {
      const next = prev === "frame_main" ? "camera_main" : "frame_main";
      try {
        localStorage.setItem("photobooth_shoot_view_mode", next);
      } catch (_) {}
      return next;
    });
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

  // Render Frame Mockup (used both in Main Stage and in PiP Corner)
  const renderFrameMockupContent = (isPiP: boolean) => {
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
                      ? isParty
                        ? "bg-purple-400/30 border-2 border-purple-500 animate-pulse z-10"
                        : "bg-emerald-400/30 border-2 border-emerald-400 animate-pulse z-10"
                      : isParty
                      ? "bg-purple-50 border border-purple-200"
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
                      <div className="absolute bottom-1 right-1 bg-black/60 rounded-full p-0.5">
                        <CheckCircle2
                          size={isPiP ? 9 : 14}
                          className={isParty ? "text-purple-400" : "text-emerald-400"}
                        />
                      </div>
                    </div>
                  ) : isCurrentTarget ? (
                    <div className={`flex flex-col items-center gap-0.5 ${isParty ? "text-purple-600" : "text-emerald-300"}`}>
                      <Camera size={isPiP ? 10 : 20} className={`animate-bounce ${isParty ? "text-purple-600" : "text-emerald-400"}`} />
                      {!isPiP && <span className="text-[10px] font-bold uppercase tracking-wider">#{shotIdx + 1}</span>}
                    </div>
                  ) : (
                    <span className={`${isPiP ? "text-[7px]" : "text-xs"} font-mono font-bold ${isParty ? "text-purple-400" : "text-stone-400"}`}>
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
        className="w-full h-full relative flex flex-col items-center justify-between p-2 select-none"
        style={{
          background: preset.bgColor,
          borderColor: preset.borderColor,
        }}
      >
        <div
          className="absolute inset-1.5 border rounded-lg pointer-events-none opacity-25"
          style={{ borderColor: preset.borderColor }}
        />

        {/* Header */}
        <div className="text-center z-10 pt-0.5">
          <div
            className={`${isPiP ? "text-[6px]" : "text-[9px]"} tracking-[0.2em] font-cinzel uppercase`}
            style={{ color: preset.secondaryTextColor }}
          >
            {isParty ? (partyConfig?.title || "RAICAB BANJAR V") : "THE WEDDING OF"}
          </div>
          <div
            className={`font-script ${isPiP ? "text-xs" : "text-xl"} leading-tight mt-0.5`}
            style={{ color: preset.textColor }}
          >
            {isParty ? (partyConfig?.subtitle || "KWARTIR CABANG BANJARNEGARA") : `${weddingConfig.brideName} & ${weddingConfig.groomName}`}
          </div>
        </div>

        {/* Photo Boxes */}
        <div
          className="w-full px-1 flex-1 min-h-0 z-10 my-1 grid gap-1.5 items-center justify-center"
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
                    ? "border-emerald-400 border-2 bg-emerald-400/15 shadow-[0_0_15px_rgba(16,185,129,0.4)] animate-pulse"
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
                    <div className="absolute bottom-1 right-1 bg-black/60 rounded-full p-0.5">
                      <CheckCircle2 size={isPiP ? 9 : 14} className={isParty ? "text-purple-400" : "text-emerald-400"} />
                    </div>
                  </div>
                ) : isCurrentTarget ? (
                  <div className="flex flex-col items-center gap-0.5 text-emerald-300">
                    <Camera size={isPiP ? 10 : 20} className="animate-bounce" />
                    {!isPiP && (
                      <span className="text-[9px] font-cinzel uppercase tracking-wider">
                        Jepret #{shotIdx + 1}
                      </span>
                    )}
                  </div>
                ) : (
                  <span
                    className={`${isPiP ? "text-[6px]" : "text-[10px]"} font-mono opacity-50`}
                    style={{ color: preset.secondaryTextColor }}
                  >
                    Foto {shotIdx + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className={`${isPiP ? "text-[6px]" : "text-[9px]"} font-sans tracking-wider z-10 pb-0.5`}
          style={{ color: preset.secondaryTextColor }}
        >
          {isParty ? (partyConfig?.eventDate || "16 - 18 Oktober 2026") : weddingConfig.weddingDate}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col max-w-[1750px] mx-auto w-full px-2 sm:px-6 py-1 relative h-full overflow-hidden min-h-0 select-none">
      {/* Shutter Flash Overlay */}
      {isFlashing && <div className="camera-flash" />}

      {/* Main Countdown Big Overlay (Visible in Center Stage during countdown) */}
      {countdown !== null && (
        <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] flex flex-col items-center justify-center z-40 pointer-events-none">
          <div
            className={`w-28 h-28 sm:w-36 sm:h-36 rounded-full border-4 ${
              isParty
                ? "border-purple-400 bg-white shadow-[0_0_50px_rgba(98,37,153,0.6)]"
                : "border-emerald-400 bg-stone-900/95 shadow-[0_0_50px_rgba(16,185,129,0.7)]"
            } flex items-center justify-center animate-[ping_1s_cubic-bezier(0,0,0.2,1)_infinite]`}
          >
            <span
              className={
                isParty
                  ? "font-extrabold text-5xl sm:text-6xl text-purple-900"
                  : "font-serif text-5xl sm:text-6xl font-bold text-emerald-300"
              }
            >
              {countdown}
            </span>
          </div>
          <span
            className={`mt-3 ${
              isParty
                ? "font-bold text-2xl sm:text-3xl text-white drop-shadow-md"
                : "font-script text-2xl sm:text-3xl text-emerald-200 drop-shadow"
            }`}
          >
            {isParty ? "Siap-siap... Senyum!" : "Bersiaplah... Senyum!"}
          </span>
        </div>
      )}

      {/* In-between shot message */}
      {isShooting && countdown === null && (
        <div
          className={`absolute top-14 left-1/2 -translate-x-1/2 px-5 py-2 rounded-full ${
            isParty
              ? "bg-white/95 border border-purple-300 text-purple-900 shadow-md"
              : "bg-emerald-950/90 border border-emerald-400/50 text-emerald-200"
          } text-xs font-semibold tracking-wider flex items-center gap-2 shadow-xl z-40 animate-pulse`}
        >
          <Sparkles size={15} className={`${isParty ? "text-purple-600" : "text-emerald-400"} animate-spin`} />
          <span>Foto {currentShotIndex} Tersimpan! Bersiap foto selanjutnya...</span>
        </div>
      )}

      {/* Top Bar: Title, Shot Counter, and View & Camera Controls */}
      <div className="flex items-center justify-between mb-1 px-1 shrink-0 z-20">
        {/* Left: Back & Title */}
        <div className="flex items-center gap-2 sm:gap-3">
          {!isShooting && (
            <button
              onClick={() => {
                soundFx.playChime();
                onBack();
              }}
              className={`${
                isParty ? "btn-party-outline" : "btn-emerald-outline"
              } px-3.5 py-1 rounded-full text-xs cursor-pointer hover:scale-105 transition-transform flex items-center gap-1.5 font-medium`}
            >
              <ArrowLeft size={13} />
              <span>Kembali</span>
            </button>
          )}
          <span
            className={
              isParty
                ? "font-bold text-xs sm:text-sm tracking-wider text-purple-900 uppercase"
                : "font-serif text-xs sm:text-sm tracking-wider text-emerald-900 uppercase font-bold"
            }
          >
            {layout.name}
          </span>
          <span className={`text-xs ${isParty ? "text-purple-700 font-medium" : "text-emerald-700 font-semibold"}`}>
            • {isShooting ? `Foto ${currentShotIndex} dari ${layout.totalPhotos}` : `${layout.totalPhotos} Jepretan`}
          </span>
        </div>

        {/* Right: View Toggle, Camera Rotate, Mirror */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* View Toggle Button */}
          <button
            onClick={toggleViewMode}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-all cursor-pointer ${
              isParty
                ? "bg-purple-100 border-purple-300 text-purple-900 hover:bg-purple-200"
                : "bg-emerald-100/80 border-emerald-400 text-emerald-900 hover:bg-emerald-200/90 font-semibold"
            }`}
            title="Beralih antara Bingkai Penuh & Kamera Penuh"
          >
            <Repeat size={13} />
            <span className="hidden sm:inline">
              {viewMode === "frame_main" ? "Tukar: Kamera Penuh" : "Tukar: Frame Penuh"}
            </span>
            <span className="sm:hidden">Tukar</span>
          </button>

          {/* Camera Rotation */}
          {onChangeCameraRotation && (
            <button
              onClick={() => {
                soundFx.playChime();
                const next = (
                  cameraRotation === 0 ? 90 : cameraRotation === 90 ? 180 : cameraRotation === 180 ? 270 : 0
                ) as 0 | 90 | 180 | 270;
                onChangeCameraRotation(next);
              }}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-all cursor-pointer ${
                cameraRotation !== 0
                  ? isParty
                    ? "bg-purple-100 border-purple-400 text-purple-900 font-bold shadow-sm"
                    : "bg-emerald-600 border-emerald-400 text-white font-bold shadow-sm"
                  : isParty
                  ? "bg-white/80 border-purple-200 text-purple-700 hover:bg-white"
                  : "bg-white/80 border-emerald-200 text-emerald-800 hover:bg-white"
              }`}
              title="Putar Orientasi Kamera (0° / 90° / 180° / 270°)"
            >
              <RotateCw size={13} />
              <span>Rotasi {cameraRotation}°</span>
            </button>
          )}

          {/* Mirror Toggle */}
          <button
            onClick={() => {
              soundFx.playChime();
              setMirror(!mirror);
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border transition-all cursor-pointer ${
              mirror
                ? isParty
                  ? "bg-purple-100 border-purple-400 text-purple-900 font-bold shadow-sm"
                  : "bg-emerald-600 border-emerald-400 text-white font-bold shadow-sm"
                : isParty
                ? "bg-white/80 border-purple-200 text-purple-700 hover:bg-white"
                : "bg-white/80 border-emerald-200 text-emerald-800 hover:bg-white"
            }`}
            title="Cermin / Flip Kamera"
          >
            <FlipHorizontal size={14} />
            <span>Mirror {mirror ? "ON" : "OFF"}</span>
          </button>
        </div>
      </div>

      {/* Main Full Viewport Area */}
      <div className="flex-1 relative flex items-center justify-center min-h-0 w-full overflow-hidden pb-16 sm:pb-20">
        {/* ================= 1. CAMERA CONTAINER (Single Persistent DOM Node) ================= */}
        <div
          className={
            viewMode === "camera_main"
              ? `relative h-full w-auto max-h-[72vh] sm:max-h-[76vh] lg:max-h-[78vh] xl:max-h-[80vh] max-w-full rounded-2xl overflow-hidden border-2 ${
                  isParty
                    ? "border-purple-300/80 bg-black shadow-[0_15px_40px_rgba(98,37,153,0.18)]"
                    : "border-emerald-400/50 bg-stone-950 shadow-[0_25px_60px_rgba(0,0,0,0.85)]"
                } flex items-center justify-center transition-all duration-300 z-10`
              : `absolute top-1 right-1 sm:top-2 sm:right-3 md:right-4 z-30 w-[112px] sm:w-[125px] md:w-[135px] rounded-xl overflow-hidden border-2 ${
                  isParty
                    ? "border-purple-400 shadow-xl hover:border-purple-300"
                    : "border-emerald-400 shadow-[0_10px_35px_rgba(0,0,0,0.6)] hover:border-emerald-300"
                } bg-stone-950 cursor-pointer hover:scale-105 transition-all duration-200 group select-none`
          }
          style={{
            aspectRatio: `${targetPhotoRatio}`,
          }}
          onClick={() => {
            if (viewMode === "frame_main") {
              toggleViewMode();
            }
          }}
          title={viewMode === "frame_main" ? "Klik untuk melihat Kamera Penuh" : undefined}
        >
          {cameraError ? (
            <div className="text-center p-4 max-w-md">
              <Camera size={36} className="text-rose-400 mx-auto mb-2 opacity-60" />
              <h3 className="font-serif text-sm text-rose-200 mb-1">Kamera Bermasalah</h3>
              <p className="text-[10px] text-stone-400 mb-3">{cameraError}</p>
              <button
                onClick={() => window.location.reload()}
                className={`${isParty ? "btn-party-outline" : "btn-gold-outline"} px-3 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5`}
              >
                <RefreshCw size={12} /> Muat Ulang
              </button>
            </div>
          ) : (
            <>
              {/* HTML5 Video: Never unmounts, keeping webcam stream 100% active */}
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

              {/* Corner Framing Brackets */}
              <div
                className={`absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 ${
                  isParty ? "border-purple-400" : "border-emerald-400"
                } pointer-events-none z-10`}
              />
              <div
                className={`absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 ${
                  isParty ? "border-purple-400" : "border-emerald-400"
                } pointer-events-none z-10`}
              />
              <div
                className={`absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 ${
                  isParty ? "border-purple-400" : "border-emerald-400"
                } pointer-events-none z-10`}
              />
              <div
                className={`absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 ${
                  isParty ? "border-purple-400" : "border-emerald-400"
                } pointer-events-none z-10`}
              />

              {/* PiP Badge when in frame_main mode */}
              {viewMode === "frame_main" && (
                <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-black/75 backdrop-blur-xs text-[8px] font-bold text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity z-20 pointer-events-none whitespace-nowrap">
                  <span>⇄ Kamera</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* ================= 2. FRAME MOCKUP CONTAINER (Single Persistent DOM Node) ================= */}
        <div
          className={
            viewMode === "frame_main"
              ? `relative h-full w-auto max-h-[72vh] sm:max-h-[76vh] lg:max-h-[78vh] xl:max-h-[80vh] rounded-2xl overflow-hidden border-2 ${
                  isParty
                    ? "border-purple-200/80 bg-white shadow-xl"
                    : "border-emerald-400/40 bg-stone-950 shadow-[0_25px_60px_rgba(0,0,0,0.85)]"
                } flex items-center justify-center transition-all duration-300 z-10 select-none`
              : `absolute top-1 right-1 sm:top-2 sm:right-3 md:right-4 z-30 w-[112px] sm:w-[125px] md:w-[135px] rounded-xl overflow-hidden border-2 ${
                  isParty
                    ? "border-purple-400 shadow-xl hover:border-purple-300"
                    : "border-emerald-400 shadow-[0_10px_35px_rgba(0,0,0,0.6)] hover:border-emerald-300"
                } bg-stone-950 cursor-pointer hover:scale-105 transition-all duration-200 group select-none`
          }
          style={{
            aspectRatio: `${effectiveFrameRatio}`,
          }}
          onClick={() => {
            if (viewMode === "camera_main") {
              toggleViewMode();
            }
          }}
          title={viewMode === "camera_main" ? "Klik untuk melihat Frame Penuh" : undefined}
        >
          {renderFrameMockupContent(viewMode === "camera_main")}

          {/* PiP Badge when in camera_main mode */}
          {viewMode === "camera_main" && (
            <div className="absolute top-1 left-1/2 -translate-x-1/2 bg-black/75 backdrop-blur-xs text-[8px] font-bold text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity z-20 pointer-events-none whitespace-nowrap">
              <span>⇄ Frame</span>
            </div>
          )}
        </div>
      </div>

      {/* Floating Prominent Action Button at Bottom Center */}
      <div className="absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
        <button
          onClick={() => {
            soundFx.playChime();
            startShootSequence();
          }}
          disabled={isShooting || !!cameraError}
          className={`px-8 py-3.5 sm:px-12 sm:py-4 rounded-full flex items-center justify-center gap-2.5 text-xs sm:text-sm font-bold tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 hover:scale-105 active:scale-95 shadow-[0_10px_35px_rgba(4,120,87,0.45)] border ${
            isParty
              ? "btn-party shadow-[0_8px_30px_rgba(98,37,153,0.35)]"
              : "bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400/50"
          }`}
        >
          {isShooting ? (
            <>
              <Sparkles size={18} className="animate-spin text-emerald-100" />
              <span>MENGAMBIL FOTO {currentShotIndex}/{layout.totalPhotos}...</span>
            </>
          ) : (
            <>
              <Camera size={18} className="text-emerald-100" />
              <span>AMBIL FOTO SEKARANG</span>
              <span className="text-[10px] opacity-75 font-mono ml-1 hidden sm:inline">(Space)</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
