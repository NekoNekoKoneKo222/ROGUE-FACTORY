import type { WeaponId, WeaponSkin } from '../shared/types.ts';
import { WEAPONS_BY_ID } from '../shared/weapons.ts';

interface WeaponIconProps {
  weaponId: WeaponId;
  size?: number;
  colored?: boolean;
  skin?: WeaponSkin;
  className?: string;
}

export function WeaponIcon({
  weaponId,
  size = 36,
  colored = false,
  skin = 'DEFAULT',
  className = '',
}: WeaponIconProps) {
  const def = WEAPONS_BY_ID[weaponId];
  const inv = skin === 'INVERTED';
  const mastery = skin === 'MASTERY';
  const primary = mastery
    ? '#C99710'
    : colored
      ? def.color
      : inv
        ? '#F5F4EE'
        : '#111113';
  const secondary = inv ? '#111113' : '#F5F4EE';
  const stroke = mastery ? '#111113' : '#111113';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {weaponId === 'HAMMER' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="20" y="18" width="8" height="24" fill={secondary} />
          <rect x="8" y="6" width="32" height="15" fill={primary} />
          <line x1="14" y1="6" x2="14" y2="21" />
          <line x1="34" y1="6" x2="34" y2="21" />
        </g>
      )}
      {weaponId === 'BOXING' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="11" y="10" width="26" height="22" rx="9" fill={primary} />
          <rect x="7" y="18" width="9" height="12" rx="4" fill={primary} />
          <rect x="14" y="31" width="20" height="8" fill={secondary} />
        </g>
      )}
      {weaponId === 'RECOIL_CANNON' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <polygon points="8,18 39,13 39,35 8,30" fill={primary} />
          <rect x="13" y="19" width="6" height="10" fill={secondary} />
          <circle cx="16" cy="36" r="5" fill={secondary} />
        </g>
      )}
      {weaponId === 'FAN' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <circle cx="24" cy="24" r="16" fill={secondary} />
          <path d="M24 24 L19 10 L29 10 Z" fill={primary} />
          <path d="M24 24 L37 22 L33 32 Z" fill={primary} />
          <path d="M24 24 L15 32 L11 22 Z" fill={primary} />
          <circle cx="24" cy="24" r="3.5" fill={secondary} />
        </g>
      )}
      {weaponId === 'PLUNGER' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="6" y="21" width="24" height="6" fill={secondary} />
          <path d="M30 11 C40 11 40 37 30 37 Z" fill={primary} />
          <line x1="30" y1="9" x2="30" y2="39" />
        </g>
      )}
      {weaponId === 'SPRING' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
          <rect x="7" y="11" width="5" height="26" fill={primary} />
          <polyline points="12,15 17,33 22,15 27,33 32,15 36,24" stroke={primary} strokeWidth="3.4" />
          <rect x="36" y="11" width="5" height="26" fill={primary} />
        </g>
      )}
      {weaponId === 'UMBRELLA' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
          <path d="M7 24 C7 11 41 11 41 24 Z" fill={primary} />
          <line x1="24" y1="24" x2="24" y2="38" />
          <path d="M24 38 C24 42 18 42 18 38" />
        </g>
      )}
      {weaponId === 'FISHING_ROD' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 38 Q18 14 39 10" stroke={primary} strokeWidth="3.2" />
          <line x1="39" y1="10" x2="39" y2="31" strokeWidth="2" />
          <path d="M39 31 C39 36 33 36 33 32" strokeWidth="2.4" />
          <circle cx="15" cy="30" r="4.5" fill={secondary} />
        </g>
      )}
      {weaponId === 'MAGNET' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <path d="M12 10 V26 C12 34 36 34 36 26 V10 H28 V25 C28 28 20 28 20 25 V10 Z" fill={primary} />
          <rect x="12" y="10" width="8" height="7" fill={secondary} />
          <rect x="28" y="10" width="8" height="7" fill={secondary} />
        </g>
      )}
      {weaponId === 'CHAIR' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="12" y="8" width="6" height="18" fill={primary} />
          <rect x="12" y="23" width="24" height="6" fill={primary} />
          <line x1="14" y1="29" x2="12" y2="41" />
          <line x1="34" y1="29" x2="36" y2="41" />
        </g>
      )}
      {weaponId === 'BALLOON' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
          <ellipse cx="24" cy="19" rx="12" ry="14" fill={primary} />
          <polygon points="21,33 27,33 24,36" fill={primary} />
          <path d="M24 36 Q28 40 22 43" strokeWidth="2.2" />
          <circle cx="19" cy="14" r="2.2" fill={secondary} stroke="none" />
        </g>
      )}
      {weaponId === 'TRAMPOLINE' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
          <rect x="6" y="18" width="36" height="9" fill={primary} />
          <line x1="11" y1="27" x2="8" y2="39" />
          <line x1="24" y1="27" x2="24" y2="39" />
          <line x1="37" y1="27" x2="40" y2="39" />
          <path d="M18 13 L24 8 L30 13" strokeWidth="2.4" />
        </g>
      )}
      {weaponId === 'VACUUM' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="7" y="16" width="20" height="16" fill={primary} />
          <polygon points="27,20 41,11 41,37 27,28" fill={secondary} />
          <circle cx="15" cy="24" r="3" fill={secondary} />
        </g>
      )}
      {weaponId === 'ROCKET' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <path d="M41 24 L30 14 H12 L8 20 V28 L12 34 H30 Z" fill={primary} />
          <polygon points="12,14 6,8 19,14" fill={secondary} />
          <polygon points="12,34 6,40 19,34" fill={secondary} />
          <circle cx="24" cy="24" r="4" fill={secondary} />
        </g>
      )}
      {weaponId === 'RUBBER_ROPE' && (
        <g stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="24" cy="24" rx="16" ry="9" transform="rotate(-18 24 24)" stroke={primary} strokeWidth="4.2" />
          <circle cx="10" cy="29" r="3.5" fill={secondary} />
          <circle cx="38" cy="19" r="3.5" fill={secondary} />
        </g>
      )}
      {weaponId === 'SHIELD' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <path d="M11 8 H37 V23 C37 32 24 41 24 41 C24 41 11 32 11 23 Z" fill={primary} />
          <line x1="24" y1="8" x2="24" y2="40" stroke={secondary} strokeWidth="3" />
          <line x1="12" y1="21" x2="36" y2="21" stroke={secondary} strokeWidth="3" />
        </g>
      )}
      {weaponId === 'BLACK_HOLE' && (
        <g>
          <ellipse cx="24" cy="24" rx="19" ry="7" transform="rotate(-24 24 24)" stroke={primary} strokeWidth="3.2" />
          <circle cx="24" cy="24" r="9.5" fill="#111113" stroke={secondary} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'REVERSE_MIRROR' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <rect x="16" y="7" width="16" height="34" fill={colored ? '#7DD3FC' : secondary} />
          <rect x="12" y="7" width="4" height="34" fill={primary} />
          <line x1="19" y1="16" x2="29" y2="11" stroke={stroke} strokeWidth="2" />
          <line x1="19" y1="25" x2="29" y2="20" stroke={stroke} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'STONE' && (
        <g stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <polygon points="10,20 20,9 35,14 40,28 29,38 13,34" fill={primary} />
          <polyline points="20,9 24,22 35,14" stroke={secondary} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'SUCTION' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <path d="M10 34 C10 18 38 18 38 34 Z" fill={primary} />
          <ellipse cx="24" cy="34" rx="15" ry="4.5" fill={colored ? '#67E8F9' : secondary} />
          <path d="M20 21 V15 H28 V21" fill={secondary} />
          <circle cx="24" cy="11" r="4" fill={secondary} />
          <path d="M15 28 Q18 24 22 23" stroke={secondary} strokeWidth="2" />
          <line x1="12" y1="41" x2="15" y2="39" stroke={colored ? '#06B6D4' : stroke} strokeWidth="2" />
          <line x1="36" y1="41" x2="33" y2="39" stroke={colored ? '#06B6D4' : stroke} strokeWidth="2" />
          <line x1="24" y1="42" x2="24" y2="40" stroke={colored ? '#06B6D4' : stroke} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'GRAVITY' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <polygon points="24,8 38,16 38,32 24,40 10,32 10,16" fill={primary} />
          <line x1="24" y1="15" x2="24" y2="33" stroke={secondary} strokeWidth="2.6" />
          <polyline points="19,28 24,33 29,28" stroke={secondary} strokeWidth="2.6" />
          <circle cx="24" cy="24" r="18" stroke={colored ? def.color : stroke} strokeWidth="1.6" strokeDasharray="4 4" opacity="0.7" />
        </g>
      )}
      {weaponId === 'ICE' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <polygon points="24,7 39,17 34,37 14,37 9,17" fill={colored ? '#7DD3FC' : primary} />
          <polyline points="14,19 24,25 34,19" stroke={secondary} strokeWidth="2.2" />
          <line x1="24" y1="25" x2="24" y2="37" stroke={secondary} strokeWidth="2.2" />
        </g>
      )}
      {weaponId === 'GLUE' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <polygon points="21,7 27,7 29,15 19,15" fill={secondary} />
          <rect x="14" y="15" width="20" height="24" rx="4" fill={primary} />
          <path d="M19 24 Q24 30 29 24" stroke={secondary} strokeWidth="2.4" />
          <circle cx="24" cy="33" r="3" fill={secondary} />
        </g>
      )}
      {weaponId === 'WEIGHT' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <circle cx="24" cy="11" r="4.5" fill={secondary} />
          <polygon points="15,15 33,15 39,40 9,40" fill={primary} />
          <rect x="18" y="25" width="12" height="5" fill={secondary} />
        </g>
      )}
      {weaponId === 'RUBBER' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <circle cx="24" cy="24" r="14" fill={primary} />
          <path d="M15 19 Q24 14 33 19" stroke={secondary} strokeWidth="2.4" />
          <path d="M13 31 L8 37 M35 31 L40 37" stroke={stroke} strokeWidth="2.4" />
          <path d="M19 30 Q24 34 29 30" stroke={secondary} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'WHEEL' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <circle cx="24" cy="24" r="16" fill={primary} />
          <circle cx="24" cy="24" r="8" fill={secondary} />
          <line x1="24" y1="8" x2="24" y2="16" strokeWidth="3" />
          <line x1="24" y1="32" x2="24" y2="40" strokeWidth="3" />
          <line x1="8" y1="24" x2="16" y2="24" strokeWidth="3" />
          <line x1="32" y1="24" x2="40" y2="24" strokeWidth="3" />
        </g>
      )}
      {weaponId === 'PENCIL' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <polygon points="11,31 31,11 39,19 19,39" fill={primary} />
          <polygon points="11,31 19,39 8,40" fill={secondary} />
          <polygon points="31,11 35,7 41,13 39,19" fill={colored ? '#F87171' : secondary} />
        </g>
      )}
      {weaponId === 'PORTAL' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <ellipse cx="16" cy="24" rx="8" ry="15" fill={primary} />
          <ellipse cx="32" cy="24" rx="8" ry="15" fill={colored ? '#06B6D4' : secondary} />
          <ellipse cx="16" cy="24" rx="4" ry="9" fill={secondary} />
          <ellipse cx="32" cy="24" rx="4" ry="9" fill={colored ? '#E0F2FE' : '#111113'} />
        </g>
      )}
      {weaponId === 'ZIPPER' && (
        <g stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
          <rect x="19" y="8" width="10" height="32" fill={secondary} />
          <line x1="24" y1="8" x2="24" y2="40" />
          <line x1="19" y1="14" x2="24" y2="14" />
          <line x1="24" y1="18" x2="29" y2="18" />
          <line x1="19" y1="22" x2="24" y2="22" />
          <line x1="24" y1="26" x2="29" y2="26" />
          <rect x="20" y="29" width="8" height="10" rx="2" fill={primary} />
        </g>
      )}
      {weaponId === 'PROPELLER' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <rect x="22" y="20" width="4" height="18" fill={secondary} />
          <ellipse cx="13" cy="18" rx="9" ry="4.5" fill={primary} />
          <ellipse cx="35" cy="18" rx="9" ry="4.5" fill={primary} />
          <circle cx="24" cy="18" r="4" fill={secondary} />
        </g>
      )}
      {weaponId === 'PUPPET' && (
        <g stroke={stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="10" y1="12" x2="38" y2="12" strokeWidth="3.5" />
          <line x1="14" y1="12" x2="14" y2="30" stroke={primary} strokeWidth="2" />
          <line x1="24" y1="12" x2="24" y2="24" stroke={primary} strokeWidth="2" />
          <line x1="34" y1="12" x2="34" y2="30" stroke={primary} strokeWidth="2" />
          <circle cx="24" cy="28" r="5" fill={primary} />
          <line x1="14" y1="30" x2="24" y2="35" />
          <line x1="34" y1="30" x2="24" y2="35" />
        </g>
      )}
      {weaponId === 'BONELESS' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 10 Q28 16 14 25 Q28 34 14 40 L34 40 Q22 33 34 25 Q22 17 34 10 Z" fill={primary} />
          <circle cx="22" cy="20" r="1.8" fill={secondary} stroke="none" />
          <circle cx="27" cy="31" r="1.8" fill={secondary} stroke="none" />
        </g>
      )}
      {weaponId === 'STATUE' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <circle cx="24" cy="12" r="5.5" fill={primary} />
          <rect x="17" y="18" width="14" height="15" rx="2" fill={primary} />
          <rect x="12" y="33" width="24" height="7" fill={secondary} />
        </g>
      )}
      {weaponId === 'STRETCH' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <path d="M8 24 H36" stroke={primary} strokeWidth="6" />
          <circle cx="9" cy="24" r="4.5" fill={secondary} />
          <path d="M33 17 L41 24 L33 31" fill={primary} />
        </g>
      )}
      {weaponId === 'COPY' && (
        <g stroke={stroke} strokeWidth="2.5" strokeLinejoin="round">
          <rect x="9" y="14" width="18" height="24" rx="2" fill={secondary} />
          <rect x="21" y="9" width="18" height="24" rx="2" fill={primary} />
          <line x1="25" y1="16" x2="35" y2="16" stroke={secondary} strokeWidth="2" />
          <line x1="25" y1="22" x2="35" y2="22" stroke={secondary} strokeWidth="2" />
        </g>
      )}
      {weaponId === 'REMOTE' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <rect x="15" y="11" width="18" height="30" rx="4" fill={primary} />
          <circle cx="24" cy="19" r="3.5" fill={secondary} />
          <rect x="19" y="27" width="4" height="4" fill={secondary} />
          <rect x="25" y="27" width="4" height="4" fill={secondary} />
          <path d="M18 7 Q24 3 30 7" stroke={colored ? def.color : stroke} strokeWidth="2.2" fill="none" />
        </g>
      )}
      {weaponId === 'CLOCK' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <circle cx="24" cy="25" r="15" fill={secondary} />
          <circle cx="24" cy="25" r="12" fill={primary} opacity="0.28" stroke="none" />
          <line x1="24" y1="25" x2="24" y2="15" strokeWidth="2.8" />
          <line x1="24" y1="25" x2="31" y2="28" strokeWidth="2.8" />
          <rect x="20" y="6" width="8" height="4" fill={primary} />
        </g>
      )}
      {weaponId === 'SWAP' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 17 H36 L30 11" stroke={primary} strokeWidth="3.2" fill="none" />
          <path d="M38 31 H12 L18 37" stroke={colored ? '#06B6D4' : stroke} strokeWidth="3.2" fill="none" />
        </g>
      )}
      {weaponId === 'ERASER' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <polygon points="8,28 24,12 40,20 24,36" fill={secondary} />
          <polygon points="8,28 18,18 34,26 24,36" fill={primary} />
          <line x1="8" y1="39" x2="40" y2="39" strokeDasharray="3 3" strokeWidth="2" />
        </g>
      )}
      {weaponId === 'PAINT' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <rect x="21" y="7" width="6" height="19" fill={secondary} />
          <path d="M16 26 H32 L35 39 H13 Z" fill={primary} />
          <line x1="19" y1="32" x2="19" y2="39" stroke={secondary} strokeWidth="2" />
          <line x1="29" y1="32" x2="29" y2="39" stroke={secondary} strokeWidth="2" />
          <circle cx="37" cy="14" r="3" fill={colored ? '#38BDF8' : stroke} stroke="none" />
          <circle cx="11" cy="19" r="2.6" fill={colored ? '#EAB308' : stroke} stroke="none" />
        </g>
      )}
      {weaponId === 'EMPTY_HAND' && (
        <g stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
          <rect x="12" y="21" width="24" height="16" rx="4" fill={primary} />
          <rect x="12" y="13" width="6" height="11" rx="2" fill={secondary} />
          <rect x="18" y="10" width="6" height="14" rx="2" fill={secondary} />
          <rect x="24" y="11" width="6" height="13" rx="2" fill={secondary} />
          <rect x="30" y="14" width="6" height="10" rx="2" fill={secondary} />
        </g>
      )}
      {mastery && (
        <rect x="2" y="2" width="44" height="44" stroke="#C99710" strokeWidth="2.2" />
      )}
    </svg>
  );
}
