import React from "react";
import { Maximize2, Minimize2, Settings, Volume2, VolumeX, Sparkles, Paintbrush } from "lucide-react";
import { CustomHomeDesign, PartyConfig, ThemeMode, WeddingConfig } from "../types";
import { soundFx } from "../lib/audio";
import { getActiveEventId } from "../lib/eventContext";

interface HeaderProps {
  themeMode?: ThemeMode;
  weddingConfig: WeddingConfig;
  partyConfig?: PartyConfig;
  customDesign?: CustomHomeDesign;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenAdmin: () => void;
  onOpenStudio?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  themeMode = "wedding",
  weddingConfig,
  partyConfig,
  customDesign,
  soundEnabled,
  onToggleSound,
  isFullscreen,
  onToggleFullscreen,
  onOpenAdmin,
  onOpenStudio,
}) => {
  const isParty = themeMode === "party";
  const isCustom = themeMode === "custom" && Boolean(customDesign);

  const brandTitle =
    isCustom
      ? customDesign?.headerBrandText || "Custom Photobooth"
      : isParty
      ? "RAICAB BANJAR V • PHOTOBOOTH"
      : "PHOTOBOOTH EDITION";

  const brandSubtitle =
    isCustom
      ? customDesign?.headerSubtitleText || "Photobooth"
      : isParty
      ? partyConfig?.eventName || "RAIMUNA CABANG V BANJARNEGARA"
      : "GREAS HEVELORA 42";

  return (
    <header className={`w-full px-3 sm:px-6 py-2 sm:py-3 flex items-center justify-between z-30 select-none shrink-0 gap-2 transition-colors ${
      isParty
        ? "bg-white/85 backdrop-blur-md border-b border-orange-200/60 shadow-sm"
        : "bg-white/85 backdrop-blur-md border-b border-pink-100 shadow-sm"
    }`}>
      {/* Left: Branding */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {isCustom && customDesign ? (
          <>
            {customDesign.showLogo && customDesign.logoUrl ? (
              <div className="h-8 sm:h-9 px-1.5 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-orange-200">
                <img
                  src={customDesign.logoUrl}
                  alt="Logo"
                  className="h-6 sm:h-7 object-contain"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = "none";
                  }}
                />
              </div>
            ) : getActiveEventId() === "event-2" ? (
          <>
            <div className="h-8 sm:h-9 px-2 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-[#16B1B8]/30">
              <img
                src="/ruangguru-logo.png"
                alt="Ruangguru"
                className="h-5 sm:h-6 object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#16B1B8] uppercase truncate">
                YODHA PHOTOBOOTH
              </span>
              <span className="font-sans font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                Ruangguru Goes to SMAN 3 Cilacap
              </span>
            </div>
          </>
        ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-[#FF7A00] to-[#00A3E0] flex items-center justify-center text-white shadow-sm shrink-0">
                <Sparkles size={16} />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#FF7A00] uppercase truncate">
                {brandTitle}
              </span>
              <span className="font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                {brandSubtitle}
              </span>
            </div>
          </>
        ) : isParty ? (
          <>
            <div className="h-8 sm:h-9 px-1.5 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-orange-200">
              <img
                src="/assets/raicab/logo-raicab-banjar.png"
                alt="RAICAB BANJAR V"
                className="h-6 sm:h-7 object-contain"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#FF7A00] uppercase truncate">
                RAICAB BANJAR V • PHOTOBOOTH
              </span>
              <span className="font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                {partyConfig?.eventName || "RAIMUNA CABANG V BANJARNEGARA"}
              </span>
            </div>
          </>
        ) : getActiveEventId() === "event-2" ? (
          <>
            <div className="h-8 sm:h-9 px-2 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-[#16B1B8]/30">
              <img
                src="/ruangguru-logo.png"
                alt="Ruangguru"
                className="h-5 sm:h-6 object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#16B1B8] uppercase truncate">
                YODHA PHOTOBOOTH
              </span>
              <span className="font-sans font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                Ruangguru Goes to SMAN 3 Cilacap
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="h-8 sm:h-9 px-1.5 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-pink-200">
              <img
                src="/greas-logo.png"
                alt="GREAS HEVELORA 42"
                className="h-6 sm:h-7 object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-pink-600 uppercase truncate">
                YODHA PHOTOBOOTH
              </span>
              <span className="font-sans font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                GREAS HEVELORA 42
              </span>
            </div>
          </>
        )}
      </div>

      {/* Right: Quick Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Sound toggle */}
        <button
          onClick={() => {
            soundFx.playChime();
            onToggleSound();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            isParty
              ? "text-purple-900 hover:text-[#622599] bg-white/90 hover:bg-white border border-purple-200 shadow-sm"
              : "text-emerald-800 hover:text-emerald-950 bg-white/90 hover:bg-white border border-emerald-200 shadow-sm"
          }`}
          title={soundEnabled ? "Mute Suara" : "Aktifkan Suara"}
        >
          {soundEnabled ? (
            <Volume2 size={16} className={isParty ? "text-[#622599]" : undefined} />
          ) : getActiveEventId() === "event-2" ? (
          <>
            <div className="h-8 sm:h-9 px-2 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-[#16B1B8]/30">
              <img
                src="/ruangguru-logo.png"
                alt="Ruangguru"
                className="h-5 sm:h-6 object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#16B1B8] uppercase truncate">
                YODHA PHOTOBOOTH
              </span>
              <span className="font-sans font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                Ruangguru Goes to SMAN 3 Cilacap
              </span>
            </div>
          </>
        ) : (
            <VolumeX size={16} className={isParty ? "text-slate-400" : "text-stone-500"} />
          )}
        </button>

        {/* Fullscreen toggle */}
        <button
          onClick={() => {
            soundFx.playChime();
            onToggleFullscreen();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            isParty
              ? "text-purple-900 hover:text-[#622599] bg-white/90 hover:bg-white border border-purple-200 shadow-sm"
              : "text-emerald-800 hover:text-emerald-950 bg-white/90 hover:bg-white border border-emerald-200 shadow-sm"
          }`}
          title={isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
        >
          {isFullscreen ? (
            <Minimize2 size={16} className={isParty ? "text-[#622599]" : undefined} />
          ) : getActiveEventId() === "event-2" ? (
          <>
            <div className="h-8 sm:h-9 px-2 rounded-lg bg-white flex items-center justify-center shadow-sm shrink-0 border border-[#16B1B8]/30">
              <img
                src="/ruangguru-logo.png"
                alt="Ruangguru"
                className="h-5 sm:h-6 object-contain"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold tracking-[0.16em] text-[9px] sm:text-[11px] text-[#16B1B8] uppercase truncate">
                YODHA PHOTOBOOTH
              </span>
              <span className="font-sans font-black text-sm sm:text-base text-slate-800 leading-tight truncate max-w-[140px] sm:max-w-[280px] md:max-w-none">
                Ruangguru Goes to SMAN 3 Cilacap
              </span>
            </div>
          </>
        ) : (
            <Maximize2 size={16} className={isParty ? "text-[#622599]" : undefined} />
          )}
        </button>

        {/* Admin Gear */}
        <button
          onClick={() => {
            soundFx.playChime();
            onOpenAdmin();
          }}
          className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            isParty
              ? "text-purple-900 hover:text-[#622599] bg-white/90 hover:bg-white border border-purple-200 shadow-sm"
              : "text-emerald-800 hover:text-emerald-950 bg-white/90 hover:bg-white border border-emerald-200 shadow-sm"
          }`}
          title="Pengaturan Admin"
        >
          <Settings size={16} className={isParty ? "text-[#622599]" : undefined} />
        </button>
      </div>
    </header>
  );
};
