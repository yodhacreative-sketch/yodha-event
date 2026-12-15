import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Check, Camera, RefreshCw, RotateCw, FlipHorizontal, CheckCircle2 } from "lucide-react";
import { PHOTO_FILTERS } from "../config";
import { CameraFilter, LayoutConfig, PartyConfig, PhotoBox, ThemeMode, WeddingConfig, WeddingFramePreset } from "../types";
import { soundFx } from "../lib/audio";
import { calculateTargetPhotoRatio, getDefaultBoxesForLayout, getBoxShotIndex } from "../lib/frameLayouts";

interface ReviewScreenProps {
  photos: string[];
  layout: LayoutConfig;
  selectedFilterId: string;
  preset: WeddingFramePreset;
  customOverlayUrl?: string;
  photoBoxes?: PhotoBox[];
  weddingConfig: WeddingConfig;
  partyConfig?: PartyConfig;
  themeMode?: ThemeMode;
  onChangeFilter: (filterId: string) => void;
  onUpdatePhoto: (index: number, newPhotoData: string) => void;
  onRetakeAll: () => void;
  onConfirm: () => void;
  mirrorCamera: boolean;
  selectedCameraId?: string;
  cameraRotation?: 0 | 90 | 180 | 270;
  onChangeCameraRotation?: (r: 0 | 90 | 180 | 270) => void;
  onRetakeModeChange?: (isRetaking: boolean) => void;
}

export const ReviewScreen: React.FC<ReviewScreenProps> = ({
  photos,
  layout,
  selectedFilterId,
  preset,
  customOverlayUrl,
  photoBoxes,
  weddingConfig,
  partyConfig,
  themeMode = "wedding",
  onChangeFilter,
  onUpdatePhoto,
  onConfirm,
  mirrorCamera,
  selectedCameraId,
  cameraRotation = 0,
  onChangeCameraRotation,
  onRetakeModeChange,
}) => {
  const isParty = themeMode === "party";
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [retakeIdx, setRetakeIdx] = useState<number | null>(null);
  const [retakeCountdown, setRetakeCountdown] = useState<number | null>(null);
  const [isRetakeFlashing, setIsRetakeFlashing] = useState(false);
  const [mirror, setMirror] = useState(mirrorCamera);
  const [frameNaturalRatio, setFrameNaturalRatio] = useState<number | null>(null);
  const singleVideoRef = useRef<HTMLVideoElement | null>(null);
  const singleStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    onRetakeModeChange?.(retakeIdx !== null);
  }, [retakeIdx, onRetakeModeChange]);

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

  // Frame aspect ratio
  const effectiveFrameRatio = frameNaturalRatio || (layout.cols === 1 ? 1 / 2.8 : 2 / 3);

  // Target photo box for retake
  const activeBoxes = photoBoxes && photoBoxes.length > 0 ? photoBoxes : getDefaultBoxesForLayout(layout.id);
  const retakeTargetBox =
    retakeIdx !== null
      ? activeBoxes.find((_, idx) => getBoxShotIndex(idx, activeBoxes, layout) === retakeIdx) ||
      activeBoxes[retakeIdx] ||
      activeBoxes[0]
      : activeBoxes[0];

  // Viewfinder and capture aspect ratio for retake
  const targetPhotoRatio = useMemo(() => {
    return calculateTargetPhotoRatio(retakeTargetBox, effectiveFrameRatio, layout.aspectRatio);
  }, [retakeTargetBox, effectiveFrameRatio, layout.aspectRatio]);

  // Initialize camera for single retake
  useEffect(() => {
    if (retakeIdx === null) return;
    let active = true;

    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: selectedCameraId ? { exact: selectedCameraId } : undefined,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            facingMode: "user",
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        singleStreamRef.current = stream;
        if (singleVideoRef.current) {
          singleVideoRef.current.srcObject = stream;
          singleVideoRef.current.play().catch(() => { });
        }
      } catch (err) {
        console.error("Failed to start retake camera:", err);
      }
    }

    startCamera();

    return () => {
      active = false;
      if (singleStreamRef.current) {
        singleStreamRef.current.getTracks().forEach((t) => t.stop());
        singleStreamRef.current = null;
      }
    };
  }, [retakeIdx, selectedCameraId]);

  // Capture single shot in retake cropped to match targetPhotoRatio
  const captureSingleShot = useCallback(async () => {
    if (retakeIdx === null || retakeCountdown !== null) return;

    for (let c = 3; c > 0; c--) {
      setRetakeCountdown(c);
      soundFx.playCountdown(c);
      await new Promise((res) => setTimeout(res, 1000));
    }
    setRetakeCountdown(null);

    // Flash & Shutter
    setIsRetakeFlashing(true);
    soundFx.playShutter();
    setTimeout(() => setIsRetakeFlashing(false), 400);

    const video = singleVideoRef.current;
    if (video && video.videoWidth > 0) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const isRot90or270 = cameraRotation === 90 || cameraRotation === 270;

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
      if (ctx) {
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

        const newPhotoData = canvas.toDataURL("image/jpeg", 0.95);
        onUpdatePhoto(retakeIdx, newPhotoData);
      }
    }

    // Close retake
    setRetakeIdx(null);
  }, [retakeIdx, retakeCountdown, mirror, targetPhotoRatio, onUpdatePhoto, cameraRotation]);

  const currentFilterObj = PHOTO_FILTERS.find((f) => f.id === selectedFilterId);

  // ================= FULL-SCREEN RETAKE VIEW (Matches ShootScreen) =================
  if (retakeIdx !== null) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between overflow-hidden select-none">
        {/* Shutter Flash Overlay */}
        {isRetakeFlashing && <div className="camera-flash" />}

        {/* Fullscreen Edge-to-Edge Camera */}
        <div className="absolute inset-0 w-full h-full overflow-hidden flex items-center justify-center bg-black">
          <video
            ref={singleVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover transition-transform duration-300"
            style={{
              filter: currentFilterObj?.css || "none",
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
        </div>

        {/* Top & Bottom Vignette Gradients */}
        <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-black/70 via-black/30 to-transparent pointer-events-none z-10" />
        <div className="absolute bottom-0 inset-x-0 h-36 bg-gradient-to-t from-black/75 via-black/35 to-transparent pointer-events-none z-10" />

        {/* Countdown Overlay */}
        {retakeCountdown !== null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-40 pointer-events-none">
            <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-full border-4 border-emerald-400 bg-black/80 shadow-[0_0_60px_rgba(16,185,129,0.8)] flex items-center justify-center animate-[ping_1s_cubic-bezier(0,0,0.2,1)_infinite]">
              <span className="font-mono text-6xl sm:text-7xl font-extrabold text-emerald-300">
                {retakeCountdown}
              </span>
            </div>
            <span className="mt-4 font-mono font-bold text-2xl sm:text-3xl text-white drop-shadow tracking-wider uppercase">
              Senyum!
            </span>
          </div>
        )}

        {/* Top Overlay Row */}
        <div className="relative z-20 flex items-start justify-between p-3 sm:p-5 w-full pointer-events-auto">
          {/* Top-Left: LIVE Badge */}
          <div className="flex items-center gap-2">
            <div className="bg-black/65 backdrop-blur-md border border-white/20 text-white px-2.5 py-1 rounded-md text-[10px] sm:text-xs font-mono font-extrabold flex items-center gap-1.5 shadow">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>LIVE • ULANG #{retakeIdx + 1}</span>
            </div>
          </div>

          {/* Top-Right: PRATINJAU Card */}
          <div className="flex flex-col items-end gap-1.5">
            <div className="bg-black/80 backdrop-blur-md border-2 border-white/20 rounded-xl shadow-2xl p-2 w-[115px] sm:w-[135px] md:w-[145px] flex flex-col items-center">
              <div className="text-[10px] font-mono font-extrabold text-white tracking-widest uppercase mb-1.5 text-center">
                PRATINJAU
              </div>
              <div
                className="w-full rounded-md overflow-hidden border border-white/20 bg-stone-900 shadow relative flex items-center justify-center"
                style={{ aspectRatio: `${effectiveFrameRatio}` }}
              >
                {customOverlayUrl ? (
                  <div className="relative w-full h-full flex items-center justify-center select-none overflow-hidden">
                    <div className="absolute inset-0 w-full h-full z-10 pointer-events-none">
                      {activeBoxes.map((box, slotIdx) => {
                        const shotIdx = getBoxShotIndex(slotIdx, activeBoxes, layout);
                        const shotPhoto = photos[shotIdx];
                        const isTarget = shotIdx === retakeIdx;
                        return (
                          <div
                            key={box.id || slotIdx}
                            className={`absolute rounded overflow-hidden flex items-center justify-center transition-all ${
                              isTarget
                                ? "bg-emerald-400/30 border-2 border-emerald-400 animate-pulse z-10"
                                : shotPhoto
                                ? "bg-black"
                                : "bg-stone-800/80 border border-stone-700"
                            }`}
                            style={{
                              left: `${box.x}%`,
                              top: `${box.y}%`,
                              width: `${box.w}%`,
                              height: `${box.h}%`,
                            }}
                          >
                            {isTarget ? (
                              <Camera size={10} className="animate-bounce text-emerald-300" />
                            ) : shotPhoto ? (
                              <img src={shotPhoto} alt={`Shot ${shotIdx + 1}`} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-[7px] font-mono font-bold text-stone-400">#{shotIdx + 1}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <img
                      src={customOverlayUrl}
                      alt="Bingkai Kustom"
                      className="h-full w-auto max-h-full block pointer-events-none z-20 drop-shadow select-none"
                    />
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[9px] text-white/60 font-mono">
                    Foto #{retakeIdx + 1}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Overlay Row */}
        <div className="relative z-20 flex items-center justify-between p-3 sm:p-6 w-full pointer-events-auto">
          {/* Bottom-Left: Batal Button */}
          <button
            onClick={() => {
              soundFx.playChime();
              setRetakeIdx(null);
            }}
            disabled={retakeCountdown !== null}
            className="bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/25 hover:border-emerald-400 text-white hover:text-emerald-300 px-4 py-2 sm:px-5 sm:py-2.5 rounded-full font-sans font-semibold text-xs sm:text-sm tracking-wide shadow-xl flex items-center gap-2 cursor-pointer disabled:opacity-40 transition-all hover:scale-105 active:scale-95"
          >
            <span>←</span>
            <span>Batal</span>
          </button>

          {/* Bottom-Center: Big White Circular Shutter Button */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-6 sm:bottom-8 md:bottom-10">
            <button
              onClick={captureSingleShot}
              disabled={retakeCountdown !== null}
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white hover:bg-stone-100 active:scale-90 border-4 sm:border-[5px] border-stone-200 shadow-[0_0_35px_rgba(255,255,255,0.85)] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-all duration-150 group"
              title="Ambil Foto Ulang"
            >
              <div className="w-15 h-15 sm:w-18 sm:h-18 rounded-full border-2 border-stone-400 flex items-center justify-center">
                <Camera size={32} className="text-stone-800 group-hover:scale-110 transition-transform" />
              </div>
            </button>
          </div>

          {/* Bottom-Right: Retake Counter */}
          <div className="text-right text-white drop-shadow font-mono font-bold text-xs sm:text-sm">
            <div className="text-sm sm:text-base">#{retakeIdx + 1}/{photos.length}</div>
            <div className="text-[9px] sm:text-[10px] tracking-widest text-white/80 uppercase">ULANG</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center max-w-5xl mx-auto w-full px-2 sm:px-4 py-1 relative h-full overflow-y-auto lg:overflow-hidden min-h-0">
      {/* Centered Main 2-Column Split */}
      <div className="w-full flex flex-col lg:flex-row items-center justify-center gap-4 lg:gap-8 flex-1 min-h-0 max-h-none lg:max-h-[520px]">
        {/* ================= LEFT: Live Frame / Strip Mockup ================= */}
        {customOverlayUrl ? (
          /* Custom Uploaded Frame Overlay Mockup */
          <div className={`relative h-full max-h-[240px] sm:max-h-[340px] lg:max-h-[480px] w-fit rounded-xl overflow-hidden border ${isParty ? "border-purple-200/80 bg-white shadow-md" : "border-amber-400/40 bg-stone-950 shadow-2xl"} select-none mx-auto flex items-center justify-center shrink-0`}>
            {/* Interactive Photo Boxes beneath custom overlay */}
            <div className="absolute inset-0 w-full h-full z-10 pointer-events-auto">
              {(photoBoxes && photoBoxes.length > 0
                ? photoBoxes
                : getDefaultBoxesForLayout(layout.id)
              ).map((box, slotIdx) => {
                const shotIdx = getBoxShotIndex(slotIdx, activeBoxes, layout);
                const photoUrl = photos[shotIdx];
                const isSelected = activePhotoIdx === shotIdx;

                return (
                  <button
                    key={box.id || slotIdx}
                    type="button"
                    onClick={() => {
                      soundFx.playChime();
                      setActivePhotoIdx(shotIdx);
                    }}
                    className={`absolute rounded overflow-hidden flex items-center justify-center transition-all cursor-pointer ${isSelected
                        ? "ring-2 ring-amber-400 z-10 shadow-lg scale-[1.01]"
                        : "opacity-90 hover:opacity-100"
                      }`}
                    style={{
                      left: `${box.x}%`,
                      top: `${box.y}%`,
                      width: `${box.w}%`,
                      height: `${box.h}%`,
                    }}
                    title={`Klik untuk meninjau Foto #${slotIdx + 1}`}
                  >
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={`Foto ${slotIdx + 1}`}
                        className="w-full h-full object-cover"
                        style={{ filter: currentFilterObj?.css || "none" }}
                      />
                    ) : (
                      <span className="text-[9px] font-mono text-slate-400 font-bold">#{shotIdx + 1}</span>
                    )}
                    <div className="absolute top-1 left-1 bg-black/70 px-1 py-0.2 rounded text-[8px] font-mono text-amber-300">
                      #{shotIdx + 1}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom Overlay sits on top so photos peek cleanly through transparent holes */}
            <img
              src={customOverlayUrl}
              alt="Bingkai Kustom"
              className="h-full w-auto max-h-[240px] sm:max-h-[340px] lg:max-h-[480px] block pointer-events-none z-20 drop-shadow"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setFrameNaturalRatio(img.naturalWidth / img.naturalHeight);
                }
              }}
            />
          </div>
        ) : (
          /* Built-in Preset Theme Mockup */
          <div
            className={`w-full ${layout.cols === 1 ? "max-w-[150px] sm:max-w-[190px] xl:max-w-[210px]" : "max-w-[190px] sm:max-w-[230px] xl:max-w-[260px]"
              } h-full max-h-[240px] sm:max-h-[340px] lg:max-h-[480px] rounded-xl overflow-hidden shadow-2xl relative border flex flex-col items-center justify-between p-2.5 transition-all shrink-0 select-none`}
            style={{
              aspectRatio: layout.cols === 1 ? "1 / 2.7" : "2 / 3",
              background: preset.bgColor,
              borderColor: preset.borderColor,
            }}
          >
            <div
              className="absolute inset-1.5 border rounded-lg pointer-events-none opacity-25"
              style={{ borderColor: preset.borderColor }}
            />

            {/* Strip Header: Couple Names */}
            <div className="text-center z-10 pt-0.5">
              <div
                className="text-[7px] sm:text-[8px] tracking-[0.2em] font-cinzel uppercase"
                style={{ color: preset.secondaryTextColor }}
              >
                THE WEDDING OF
              </div>
              <div
                className="font-script text-base sm:text-lg leading-tight mt-0.5"
                style={{ color: preset.textColor }}
              >
                {weddingConfig.brideName} & {weddingConfig.groomName}
              </div>
            </div>

            {/* Interactive Photo Slots Grid */}
            <div
              className="w-full px-1 flex-1 min-h-0 z-10 my-1 grid gap-1.5 items-center justify-center"
              style={{
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
              }}
            >
              {photos.map((photoUrl, slotIdx) => {
                const isSelected = activePhotoIdx === slotIdx;

                return (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={() => {
                      soundFx.playChime();
                      setActivePhotoIdx(slotIdx);
                    }}
                    className={`w-full h-full rounded overflow-hidden relative border transition-all cursor-pointer ${isSelected
                        ? "border-amber-400 border-2 shadow-[0_0_12px_rgba(212,175,55,0.5)] scale-[1.02] z-10"
                        : "border-white/20 opacity-80 hover:opacity-100"
                      }`}
                    style={{
                      borderColor: isSelected ? undefined : preset.borderColor,
                    }}
                    title={`Klik untuk meninjau Foto #${slotIdx + 1}`}
                  >
                    <img
                      src={photoUrl}
                      alt={`Foto ${slotIdx + 1}`}
                      className="w-full h-full object-cover"
                      style={{ filter: currentFilterObj?.css || "none" }}
                    />
                    <div className="absolute top-1 left-1 bg-black/70 px-1 py-0.2 rounded text-[8px] font-mono text-amber-300">
                      #{slotIdx + 1}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Strip Footer: Date */}
            <div
              className="text-[7px] sm:text-[8px] font-sans tracking-wider z-10 pb-0.5"
              style={{ color: preset.secondaryTextColor }}
            >
              {weddingConfig.weddingDate}
            </div>
          </div>
        )}

        {/* ================= RIGHT: Photo Review, 6 Filters & Buttons ================= */}
        <div className={`flex-1 max-w-lg w-full flex flex-col justify-between h-full max-h-[480px] ${isParty
            ? "glass-party-card border border-purple-200/80 shadow-lg text-slate-800"
            : "bg-stone-900/40 border border-amber-400/15 text-stone-200 shadow-xl"
          } rounded-2xl p-3.5 backdrop-blur-sm min-h-0`}>
          {/* Header Row: Title & Photo Switcher Pills */}
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className={isParty ? "font-bold text-base sm:text-lg text-party-gradient" : "font-serif text-base sm:text-lg text-gold-gradient font-normal"}>
                {isParty ? `Tinjau Foto ${partyConfig?.title || "RAICAB BANJAR V"}` : "Tinjau Hasil Foto"}
              </h3>
              <p className={`text-[10px] ${isParty ? "text-purple-700 font-medium" : "text-stone-400"}`}>
                Pilih filter tone & klik foto jika ingin mengulang
              </p>
            </div>

            {/* Photo Tabs 1, 2, 3 */}
            <div className={`flex items-center gap-1 ${isParty ? "bg-purple-100/70 border border-purple-200" : "bg-black/40 border border-white/10"} p-0.5 rounded-lg`}>
              {photos.map((_, pIdx) => (
                <button
                  key={pIdx}
                  onClick={() => {
                    soundFx.playChime();
                    setActivePhotoIdx(pIdx);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer ${activePhotoIdx === pIdx
                      ? isParty
                        ? "bg-purple-700 text-white font-bold shadow"
                        : "bg-amber-400 text-stone-950 font-bold shadow"
                      : isParty
                        ? "text-purple-800 hover:text-purple-950"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                >
                  Foto {pIdx + 1}
                </button>
              ))}
            </div>
          </div>

          {/* Center: Big Active Photo Display */}
          <div className={`flex-1 min-h-0 rounded-xl overflow-hidden relative border-2 ${isParty ? "border-purple-300/80 bg-black shadow-md" : "border-amber-400/30 bg-stone-950 shadow-inner"
            } flex items-center justify-center mb-2.5`}>
            <img
              src={photos[activePhotoIdx]}
              alt={`Foto ${activePhotoIdx + 1}`}
              className="w-full h-full object-cover transition-all"
              style={{ filter: currentFilterObj?.css || "none" }}
            />
            <div className={`absolute top-2 left-2 px-2 py-0.5 rounded ${isParty ? "bg-white/90 text-purple-900 border border-purple-200 font-bold" : "bg-black/60 text-amber-300 border border-white/10 font-mono"
              } backdrop-blur-sm text-[10px]`}>
              Foto #{activePhotoIdx + 1}
            </div>
          </div>

          {/* Bottom Row: 2 Action Buttons */}
          <div className={`grid grid-cols-2 gap-3 pt-2 border-t ${isParty ? "border-purple-200/80" : "border-amber-400/10"}`}>
            {/* Left Button: Ulang Foto Ini */}
            <button
              onClick={() => {
                soundFx.playChime();
                setRetakeIdx(activePhotoIdx);
              }}
              className={`${isParty ? "btn-party-outline" : "btn-gold-outline"} py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer hover:scale-[1.02] active:scale-[0.98]`}
            >
              <Camera size={14} />
              <span>Ulang Foto #{activePhotoIdx + 1}</span>
            </button>

            {/* Right Button: Lanjut ke Cetak */}
            <button
              onClick={() => {
                soundFx.playChime();
                onConfirm();
              }}
              className={`${isParty ? "btn-party shadow-[0_8px_25px_rgba(98,37,153,0.35)]" : "btn-gold shadow-[0_0_15px_rgba(212,175,55,0.3)]"} py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold cursor-pointer hover:scale-[1.02] active:scale-[0.98]`}
            >
              <span>Lanjut ke Cetak</span>
              <Check size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
