import { MAPS_BY_ID } from '../shared/maps.ts';
import type { MapId } from '../shared/types.ts';

interface MapPreviewProps {
  mapId: MapId | 'RANDOM';
  active?: boolean;
}

export function MapPreview({ mapId, active = false }: MapPreviewProps) {
  if (mapId === 'RANDOM') {
    return (
      <svg viewBox="0 0 160 72" className="w-full h-14 block bg-[#EAE8DF]" aria-hidden="true">
        <line x1="16" y1="56" x2="144" y2="16" stroke="#111113" strokeWidth="1.5" strokeDasharray="4 4" />
        <text
          x="80"
          y="42"
          textAnchor="middle"
          fill="#111113"
          fontSize="24"
          fontFamily="Archivo Black, sans-serif"
        >
          ?
        </text>
      </svg>
    );
  }
  const def = MAPS_BY_ID[mapId];
  return (
    <svg
      viewBox="0 0 1600 960"
      className="w-full h-14 block"
      style={{ background: active ? '#F5F4EE' : '#EAE8DF' }}
      aria-hidden="true"
    >
      {def.platforms.map((p) => {
        const fill =
          p.kind === 'WHITE_PASS'
            ? '#FFFFFF'
            : p.kind === 'BLACK_PASS'
              ? '#111113'
              : p.kind === 'GLASS'
                ? '#D4D4D8'
                : active
                  ? p.colorHex
                  : '#27272A';
        return (
          <rect
            key={p.id}
            x={p.x - p.w / 2}
            y={p.y - p.h / 2}
            width={p.w}
            height={p.h}
            fill={fill}
            stroke="#111113"
            strokeWidth={p.kind === 'WHITE_PASS' ? 14 : 10}
            strokeDasharray={p.kind === 'WHITE_PASS' ? '28 18' : undefined}
          />
        );
      })}
    </svg>
  );
}
