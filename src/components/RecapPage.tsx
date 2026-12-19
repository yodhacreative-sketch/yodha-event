import React, { useState } from "react";
import { Printer, RefreshCw, ArrowLeft } from "lucide-react";
import { DEFAULT_EVENTS, getActiveEventId, getEventStorageKey } from "../lib/eventContext";
import { PrintRecapData } from "../lib/storage";

function loadRecapForEvent(eventId: string): PrintRecapData {
  try {
    const key = getEventStorageKey("yodha_print_recap", eventId);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        totalPrints: Number(parsed.totalPrints) || 0,
        pricePerPrint: Number(parsed.pricePerPrint) || 20000,
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    }
  } catch (_) {}
  return { totalPrints: 0, pricePerPrint: 20000, logs: [] };
}

export const RecapPage: React.FC = () => {
  const [selectedEvent, setSelectedEvent] = useState<string>(() => getActiveEventId());
  const [recap, setRecap] = useState<PrintRecapData>(() => loadRecapForEvent(getActiveEventId()));

  const handleSelectEvent = (evId: string) => {
    setSelectedEvent(evId);
    setRecap(loadRecapForEvent(evId));
  };

  const handleRefresh = () => {
    setRecap(loadRecapForEvent(selectedEvent));
  };

  const totalRevenue = recap.totalPrints * recap.pricePerPrint;

  return (
    <div className="min-h-[100dvh] bg-stone-950 text-stone-100 p-4 sm:p-6 flex flex-col items-center">
      <div className="w-full max-w-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Printer size={18} />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-white">Recap Keuangan Photobooth</h1>
              <p className="text-[11px] text-stone-400">Yodha Photobooth • Laporan Print</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRefresh}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-stone-200 cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw size={15} />
            </button>
            <a
              href={window.location.pathname}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft size={13} />
              <span>Booth</span>
            </a>
          </div>
        </div>

        {/* Event Selector */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {DEFAULT_EVENTS.map((ev) => (
            <button
              key={ev.id}
              onClick={() => handleSelectEvent(ev.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                selectedEvent === ev.id
                  ? "bg-emerald-500 text-stone-950 shadow"
                  : "bg-stone-900 border border-white/10 text-stone-300 hover:bg-stone-800"
              }`}
            >
              {ev.label}
            </button>
          ))}
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/30">
            <div className="text-[11px] text-stone-400 mb-1">Total Print</div>
            <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
              {recap.totalPrints}x
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/30">
            <div className="text-[11px] text-stone-400 mb-1">Total Uang Masuk</div>
            <div className="text-xl sm:text-3xl font-black text-emerald-300 font-mono">
              Rp {totalRevenue.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-2xl bg-stone-900 border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-stone-950 text-stone-300 uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 border-b border-white/10">No</th>
                  <th className="py-2.5 px-3 border-b border-white/10">Waktu</th>
                  <th className="py-2.5 px-3 border-b border-white/10 text-center">Print</th>
                  <th className="py-2.5 px-3 border-b border-white/10 text-right">Uang Masuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {recap.logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-stone-500">
                      Belum ada riwayat print di event ini.
                    </td>
                  </tr>
                ) : (
                  recap.logs.map((log, idx) => (
                    <tr key={log.id} className="hover:bg-white/5">
                      <td className="py-2.5 px-3 text-stone-400 font-mono">
                        {recap.logs.length - idx}
                      </td>
                      <td className="py-2.5 px-3 text-stone-300 font-mono">
                        {new Date(log.timestamp).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-center text-stone-200 font-semibold">
                        {log.copies}x
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-400 font-mono font-bold">
                        Rp {log.amount.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {recap.logs.length > 0 && (
                <tfoot className="bg-stone-950 font-bold border-t border-emerald-500/30">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-3 text-stone-200">TOTAL</td>
                    <td className="py-2.5 px-3 text-center text-emerald-400 font-mono">
                      {recap.totalPrints}x
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-300 font-mono">
                      Rp {totalRevenue.toLocaleString("id-ID")}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
