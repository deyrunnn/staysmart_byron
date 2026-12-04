import React, { useRef, useState, useEffect } from "react";
import { MapPin, AlertTriangle, CheckCircle2, RotateCcw, Plus, Minus, Layers } from "lucide-react";

// Validated Northern Rivers NSW data coverage bounds
export const NR_BOUNDS = {
  minLat: -29.95,
  maxLat: -28.10,
  minLng: 152.35,
  maxLng: 153.70,
};

export const COUNCIL_COORDS = {
  "TWEED SHIRE COUNCIL": { lat: -28.25, lng: 153.50, short: "Tweed Heads" },
  "BYRON SHIRE COUNCIL": { lat: -28.64714, lng: 153.55746, short: "Byron Bay" },
  "BALLINA SHIRE COUNCIL": { lat: -28.86, lng: 153.54, short: "Ballina" },
  "LISMORE CITY COUNCIL": { lat: -28.81, lng: 153.28, short: "Lismore" },
  "KYOGLE COUNCIL": { lat: -28.62, lng: 152.99, short: "Kyogle" },
  "RICHMOND VALLEY COUNCIL": { lat: -28.88, lng: 153.05, short: "Casino" },
  "CLARENCE VALLEY COUNCIL": { lat: -29.65, lng: 152.95, short: "Grafton" },
};

export function isInCoverage(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (Number.isNaN(la) || Number.isNaN(ln)) return false;
  return la >= NR_BOUNDS.minLat && la <= NR_BOUNDS.maxLat && ln >= NR_BOUNDS.minLng && ln <= NR_BOUNDS.maxLng;
}

const TILE = 256;
const lngToWX = (lng, z) => ((lng + 180) / 360) * TILE * (2 ** z);
const latToWY = (lat, z) => {
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE * (2 ** z);
};
const wxToLng = (wx, z) => (wx / (TILE * (2 ** z))) * 360 - 180;
const wyToLat = (wy, z) => {
  const n = Math.PI - (2 * Math.PI * wy) / (TILE * (2 ** z));
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

export default function LocationMap({ lat, lng, onChange }) {
  const boxRef = useRef(null);
  const [size, setSize] = useState({ w: 560, h: 320 });
  const [zoom, setZoom] = useState(9);
  const [center, setCenter] = useState({ lat: Number(lat) || -28.64714, lng: Number(lng) || 153.55746 });
  const [sat, setSat] = useState(false);
  const dragRef = useRef(null);

  const curLat = Number(lat);
  const curLng = Number(lng);
  const validCoords = !Number.isNaN(curLat) && !Number.isNaN(curLng);
  const inBounds = validCoords && isInCoverage(curLat, curLng);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const upd = () => setSize({ w: el.clientWidth || 560, h: el.clientHeight || 320 });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Re-center gently when council dropdown or preset jumps the coordinates far away
  useEffect(() => {
    if (!validCoords) return;
    const dx = Math.abs(lngToWX(curLng, zoom) - lngToWX(center.lng, zoom));
    const dy = Math.abs(latToWY(curLat, zoom) - latToWY(center.lat, zoom));
    if (dx > size.w * 0.42 || dy > size.h * 0.42) {
      setCenter({ lat: curLat, lng: curLng });
    }
  }, [curLat, curLng]); // eslint-disable-line

  const centerWX = lngToWX(center.lng, zoom);
  const centerWY = latToWY(center.lat, zoom);
  const originX = centerWX - size.w / 2;
  const originY = centerWY - size.h / 2;

  const maxTile = 2 ** zoom;
  const txMin = Math.floor(originX / TILE);
  const txMax = Math.floor((originX + size.w) / TILE);
  const tyMin = Math.max(0, Math.floor(originY / TILE));
  const tyMax = Math.min(maxTile - 1, Math.floor((originY + size.h) / TILE));

  const tiles = [];
  for (let tx = txMin; tx <= txMax; tx++) {
    for (let ty = tyMin; ty <= tyMax; ty++) {
      const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
      const url = sat
        ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${wrappedX}`
        : `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
      tiles.push({
        key: `${zoom}-${tx}-${ty}-${sat ? "s" : "m"}`,
        left: tx * TILE - originX,
        top: ty * TILE - originY,
        url,
      });
    }
  }

  const onPointerDown = (e) => {
    if (e.target.closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startCWX: centerWX,
      startCWY: centerWY,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
    if (d.moved) {
      setCenter({
        lat: wyToLat(d.startCWY - dy, zoom),
        lng: wxToLng(d.startCWX - dx, zoom),
      });
    }
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.moved) return;
    const rect = boxRef.current.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const nextLat = Number(wyToLat(originY + py, zoom).toFixed(5));
    const nextLng = Number(wxToLng(originX + px, zoom).toFixed(5));
    onChange(nextLat, nextLng);
  };

  // Coverage box screen coordinates
  const covLeft = lngToWX(NR_BOUNDS.minLng, zoom) - originX;
  const covRight = lngToWX(NR_BOUNDS.maxLng, zoom) - originX;
  const covTop = latToWY(NR_BOUNDS.maxLat, zoom) - originY;
  const covBottom = latToWY(NR_BOUNDS.minLat, zoom) - originY;

  const pinLeft = validCoords ? lngToWX(curLng, zoom) - originX : size.w / 2;
  const pinTop = validCoords ? latToWY(curLat, zoom) - originY : size.h / 2;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted flex items-center gap-1.5">
          <MapPin size={13} className="text-forest-700" aria-hidden="true" />
          Drag to pan, click anywhere to place pin
        </span>
        <div className="flex items-center gap-2">
          {inBounds ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-medium text-emerald-800">
              <CheckCircle2 size={12} aria-hidden="true" /> In coverage · {curLat.toFixed(3)}, {curLng.toFixed(3)}
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 font-semibold text-amber-900">
                <AlertTriangle size={12} aria-hidden="true" /> Outside coverage
              </span>
              <button
                type="button"
                onClick={() => {
                  onChange(-28.64714, 153.55746);
                  setCenter({ lat: -28.64714, lng: 153.55746 });
                  setZoom(9);
                }}
                className="inline-flex items-center gap-1 text-forest-800 hover:underline font-medium"
              >
                <RotateCcw size={11} aria-hidden="true" /> Reset to Byron
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={boxRef}
        className="relative w-full h-[300px] sm:h-[330px] rounded-xl border border-line overflow-hidden bg-[#DCE8EC] select-none cursor-grab active:cursor-grabbing touch-none"
        role="application"
        aria-label="Interactive Northern Rivers map"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { dragRef.current = null; }}
      >
        {/* Slippy map tiles */}
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            style={{ left: t.left, top: t.top, width: TILE, height: TILE }}
            className="absolute max-w-none pointer-events-none"
          />
        ))}

        {/* Northern Rivers validated coverage rectangle */}
        <div
          style={{
            left: covLeft,
            top: covTop,
            width: Math.max(0, covRight - covLeft),
            height: Math.max(0, covBottom - covTop),
          }}
          className="absolute border-2 border-dashed border-forest-800 bg-forest-900/5 rounded-lg pointer-events-none"
        >
          <span className="inline-block m-2 rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-bold text-forest-900 shadow-sm">
            Northern Rivers Data Coverage
          </span>
        </div>

        {/* Council quick-jump pills */}
        {Object.entries(COUNCIL_COORDS).map(([council, c]) => {
          const cx = lngToWX(c.lng, zoom) - originX;
          const cy = latToWY(c.lat, zoom) - originY;
          if (cx < -40 || cx > size.w + 40 || cy < -20 || cy > size.h + 20) return null;
          return (
            <button
              key={council}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(c.lat, c.lng);
              }}
              style={{ left: cx, top: cy }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/95 hover:bg-forest-900 hover:text-white text-ink border border-slate-300 shadow-sm px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap"
            >
              {c.short}
            </button>
          );
        })}

        {/* Active Drop Pin */}
        <div
          style={{ left: pinLeft, top: pinTop }}
          className="absolute -translate-x-1/2 -translate-y-full pointer-events-none drop-shadow-md"
        >
          <svg width="28" height="34" viewBox="0 0 28 34">
            <path
              d="M14 0C6.3 0 0 6.1 0 13.6C0 22.8 14 34 14 34C14 34 28 22.8 28 13.6C28 6.1 21.7 0 14 0Z"
              fill={inBounds ? "#FF5A5F" : "#D97706"}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <circle cx="14" cy="13.5" r="4.5" fill="#FFFFFF" />
          </svg>
        </div>

        {/* Top-right Kayak-style controls: Satellite toggle + Zoom +/- */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setSat((s) => !s); }}
            className="h-8 px-2.5 rounded-lg bg-white/95 hover:bg-white border border-slate-300 shadow-sm text-[11px] font-semibold text-ink inline-flex items-center gap-1.5"
            title="Toggle Street / Satellite map"
          >
            <Layers size={13} aria-hidden="true" />
            {sat ? "Map" : "Satellite"}
          </button>
          <div className="flex flex-col rounded-lg bg-white/95 border border-slate-300 shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoom((z) => Math.min(15, z + 1)); }}
              className="h-8 w-8 inline-flex items-center justify-center hover:bg-slate-100 text-ink border-b border-slate-200 self-end"
              aria-label="Zoom in"
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoom((z) => Math.max(6, z - 1)); }}
              className="h-8 w-8 inline-flex items-center justify-center hover:bg-slate-100 text-ink self-end"
              aria-label="Zoom out"
            >
              <Minus size={14} />
            </button>
          </div>
        </div>

        {/* Map attribution */}
        <div className="absolute bottom-1 right-1.5 rounded bg-white/80 px-1.5 py-0.5 text-[9px] text-slate-600 pointer-events-none">
          {sat ? "Esri World Imagery" : "© OpenStreetMap contributors"}
        </div>
      </div>
    </div>
  );
}
