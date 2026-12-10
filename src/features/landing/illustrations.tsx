import * as React from 'react';
import { cn } from '@/lib/ui/cn';

/**
 * Original flat editorial vector artwork for the landing page.
 *
 * Everything here is authored as inline SVG (no external asset requests, no
 * third-party illustration licence). Figures are deliberately abstract and
 * geometric: flat fills, rounded limbs, no faces — adult editorial rather than
 * cartoon mascots. All artwork is decorative and hidden from assistive tech;
 * section headings and copy always carry the meaning.
 */

const ink = '#241A36';
const deep = '#171122';
const fuchsia = '#A800B7';
const fuchsiaSoft = '#D46BE0';
const cobalt = '#193CB8';
const mint = '#8CCBB0';
const peach = '#F0A876';
const cream = '#FBF6EE';
const skin = '#D8A47F';
const skinDeep = '#A9754F';

function Shine({ x, y, r = 3 }: { x: number; y: number; r?: number }) {
  return (
    <g fill={fuchsia}>
      <circle cx={x} cy={y} r={r} />
      <path
        d={`M${x} ${y - r * 2.2} L${x + r * 0.7} ${y - r * 0.7} L${x + r * 2.2} ${y} L${x + r * 0.7} ${y + r * 0.7} L${x} ${y + r * 2.2} L${x - r * 0.7} ${y + r * 0.7} L${x - r * 2.2} ${y} L${x - r * 0.7} ${y - r * 0.7} Z`}
        opacity="0.9"
      />
    </g>
  );
}

function PendantLamp({ x }: { x: number }) {
  return (
    <g aria-hidden="true">
      <line x1={x} y1="8" x2={x} y2="86" stroke={ink} strokeWidth="3" />
      <path d={`M${x - 54} 148 Q${x} 62 ${x + 54} 148 Z`} fill={peach} />
      <ellipse cx={x} cy="148" rx="54" ry="9" fill={fuchsia} opacity="0.35" />
    </g>
  );
}

function Plant({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} aria-hidden="true">
      <path
        d="M0 0 C-6 -60 -34 -92 -30 -140 C-2 -122 10 -82 4 -34 Z"
        fill={mint}
      />
      <path
        d="M4 0 C16 -54 46 -76 58 -124 C24 -116 4 -76 -4 -28 Z"
        fill="#6FB79A"
      />
      <path
        d="M-2 0 C-40 -34 -66 -44 -88 -74 C-52 -78 -20 -52 4 -14 Z"
        fill="#A7DCC4"
      />
      <path
        d="M-34 0 H34 L24 74 H-24 Z"
        fill={cream}
        stroke={ink}
        strokeWidth="3"
      />
    </g>
  );
}

function RoundTable({ x, y, rx }: { x: number; y: number; rx: number }) {
  return (
    <g aria-hidden="true">
      <ellipse
        cx={x}
        cy={y + 6}
        rx={rx}
        ry={rx * 0.18}
        fill={deep}
        opacity="0.12"
      />
      <ellipse
        cx={x}
        cy={y}
        rx={rx}
        ry={rx * 0.18}
        fill={cream}
        stroke={ink}
        strokeWidth="3"
      />
      <rect x={x - 6} y={y} width="12" height="118" fill={ink} />
      <ellipse cx={x} cy={y + 120} rx="46" ry="10" fill={ink} />
      {/* plate + cup */}
      <ellipse
        cx={x - 40}
        cy={y - 6}
        rx="30"
        ry="9"
        fill="#FFFFFF"
        stroke={ink}
        strokeWidth="2.5"
      />
      <path
        d={`M${x + 26} ${y - 18} h30 v16 a12 12 0 0 1 -12 12 h-6 a12 12 0 0 1 -12 -12 Z`}
        fill="#FFFFFF"
        stroke={ink}
        strokeWidth="2.5"
      />
      <path
        d={`M${x + 56} ${y - 12} a8 8 0 0 1 0 16`}
        fill="none"
        stroke={ink}
        strokeWidth="2.5"
      />
    </g>
  );
}

function ServerFigure({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      {/* legs */}
      <path
        d="M46 360 L34 498"
        stroke={ink}
        strokeWidth="30"
        strokeLinecap="round"
      />
      <path
        d="M104 360 L120 498"
        stroke={ink}
        strokeWidth="30"
        strokeLinecap="round"
      />
      <ellipse cx="22" cy="506" rx="30" ry="11" fill={deep} />
      <ellipse cx="130" cy="506" rx="30" ry="11" fill={deep} />
      {/* trousers top */}
      <path d="M36 300 H122 L118 372 H40 Z" fill={deep} />
      {/* apron */}
      <path d="M40 196 H118 L124 330 Q79 348 34 330 Z" fill={fuchsia} />
      <path d="M40 196 H118 L116 214 H42 Z" fill="#8A0194" />
      {/* shirt */}
      <path d="M42 150 Q80 132 116 150 L118 206 H40 Z" fill={cream} />
      <path
        d="M70 150 L80 176 L90 150"
        fill="none"
        stroke={ink}
        strokeWidth="2.5"
      />
      {/* left arm holding tray */}
      <path
        d="M44 170 Q6 196 14 238"
        stroke={skin}
        strokeWidth="17"
        strokeLinecap="round"
        fill="none"
      />
      {/* right arm extended with tray */}
      <path
        d="M114 168 Q168 176 196 156"
        stroke={skin}
        strokeWidth="17"
        strokeLinecap="round"
        fill="none"
      />
      <g transform="translate(196 140)">
        <ellipse
          cx="0"
          cy="14"
          rx="52"
          ry="12"
          fill={cream}
          stroke={ink}
          strokeWidth="3"
        />
        <path
          d="M-30 10 Q-30 -22 0 -22 Q30 -22 30 10 Z"
          fill={fuchsiaSoft}
          stroke={ink}
          strokeWidth="3"
        />
        <circle cx="0" cy="-30" r="5" fill={ink} />
      </g>
      {/* neck + head */}
      <rect x="70" y="126" width="20" height="24" rx="8" fill={skinDeep} />
      <circle cx="80" cy="96" r="40" fill={skin} />
      <path
        d="M40 94 Q42 48 80 48 Q118 48 120 94 Q108 66 80 66 Q52 66 40 94 Z"
        fill={ink}
      />
      <circle cx="80" cy="44" r="15" fill={ink} />
      {/* ear */}
      <circle cx="41" cy="100" r="6" fill={skinDeep} />
    </g>
  );
}

function SeatedGuest({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      {/* stool */}
      <path
        d="M-18 250 L-34 372"
        stroke={ink}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d="M58 250 L74 372"
        stroke={ink}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <rect x="-34" y="242" width="120" height="18" rx="9" fill={peach} />
      {/* legs */}
      <path
        d="M6 236 Q-30 300 -56 356"
        stroke={cobalt}
        strokeWidth="28"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M52 236 Q50 306 44 360"
        stroke={cobalt}
        strokeWidth="28"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="-66" cy="364" rx="26" ry="10" fill={deep} />
      <ellipse cx="42" cy="368" rx="26" ry="10" fill={deep} />
      {/* torso */}
      <path d="M-4 118 Q44 104 82 128 L74 250 Q34 266 2 250 Z" fill={mint} />
      {/* arm resting toward table */}
      <path
        d="M0 150 Q-46 176 -66 206"
        stroke={skin}
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M76 148 Q108 168 118 198"
        stroke={skin}
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      {/* head */}
      <rect x="30" y="98" width="18" height="24" rx="8" fill={skinDeep} />
      <circle cx="40" cy="68" r="38" fill={skinDeep} />
      <path
        d="M2 62 Q8 20 40 20 Q76 20 80 66 Q92 96 70 104 Q72 66 40 60 Q14 66 2 62 Z"
        fill={deep}
      />
      <circle cx="78" cy="74" r="5.5" fill={skinDeep} />
      <circle cx="80" cy="90" r="3.2" fill={peach} />
    </g>
  );
}

export function HeroServiceScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 900 820"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-full overflow-visible', className)}
    >
      {/* ambient washes */}
      <path
        d="M118 764 V318 Q118 96 340 96 Q562 96 562 318 V764 Z"
        fill="#F3E6D6"
        opacity="0.85"
      />
      <path
        d="M452 764 V386 Q452 214 644 214 Q836 214 836 386 V764 Z"
        fill="#EFE0F8"
        opacity="0.9"
      />
      <circle cx="742" cy="214" r="96" fill="#FBDFC4" opacity="0.7" />
      {/* arch outline */}
      <path
        d="M176 764 V330 Q176 140 370 140 Q564 140 564 330 V764"
        fill="none"
        stroke={ink}
        strokeWidth="2.5"
        strokeDasharray="2 9"
        opacity="0.35"
      />
      <ellipse cx="470" cy="772" rx="374" ry="44" fill={deep} opacity="0.09" />
      <PendantLamp x={352} />
      <Plant x={806} y={640} scale={0.92} />
      <Plant x={132} y={690} scale={0.6} />
      <RoundTable x={506} y={606} rx={128} />
      <ServerFigure x={252} y={250} />
      <SeatedGuest x={648} y={336} />
      {/* conversation arcs */}
      <path
        d="M470 250 Q560 196 632 250"
        fill="none"
        stroke={fuchsia}
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.6"
      />
      <path
        d="M492 282 Q560 244 616 282"
        fill="none"
        stroke={cobalt}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.45"
      />
      <Shine x={690} y={196} r={3.5} />
      <Shine x={610} y={158} r={2.4} />
      <Shine x={772} y={420} r={2.6} />
    </svg>
  );
}

export function ConversationScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="-40 -10 800 500"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-full', className)}
    >
      <g transform="translate(360 220) scale(1.16) translate(-360 -220)">
        <ellipse
          cx="360"
          cy="432"
          rx="308"
          ry="26"
          fill={deep}
          opacity="0.12"
        />
        <circle cx="146" cy="128" r="82" fill={cream} opacity="0.8" />
        <circle cx="596" cy="104" r="58" fill="#FFFFFF" opacity="0.55" />
        <RoundTable x={362} y={322} rx={104} />
        <g transform="translate(112 96)">
          <path
            d="M40 214 L26 296"
            stroke={ink}
            strokeWidth="22"
            strokeLinecap="round"
          />
          <path
            d="M96 214 L110 296"
            stroke={ink}
            strokeWidth="22"
            strokeLinecap="round"
          />
          <ellipse cx="18" cy="302" rx="24" ry="9" fill={deep} />
          <ellipse cx="118" cy="302" rx="24" ry="9" fill={deep} />
          <path
            d="M30 118 Q74 100 112 122 L108 224 Q70 240 26 224 Z"
            fill={fuchsia}
          />
          <path
            d="M28 122 Q4 150 -2 186"
            stroke={skin}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M110 124 Q140 148 150 178"
            stroke={skin}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="60" y="96" width="16" height="22" rx="7" fill={skinDeep} />
          <circle cx="68" cy="70" r="34" fill={skin} />
          <path
            d="M34 68 Q38 30 68 30 Q100 30 102 70 Q92 48 68 46 Q44 48 34 68 Z"
            fill={ink}
          />
        </g>
        <g transform="translate(520 132)">
          <path
            d="M-6 200 Q-34 258 -54 296"
            stroke={cobalt}
            strokeWidth="24"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M40 200 Q46 250 48 296"
            stroke={cobalt}
            strokeWidth="24"
            strokeLinecap="round"
            fill="none"
          />
          <ellipse cx="-62" cy="302" rx="24" ry="9" fill={deep} />
          <ellipse cx="46" cy="302" rx="24" ry="9" fill={deep} />
          <rect x="-34" y="188" width="104" height="16" rx="8" fill={peach} />
          <path d="M-2 88 Q38 76 70 96 L64 196 Q30 210 0 196 Z" fill={mint} />
          <path
            d="M-2 112 Q-36 138 -46 166"
            stroke={skinDeep}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M66 112 Q92 132 98 158"
            stroke={skinDeep}
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="24" y="70" width="16" height="22" rx="7" fill={skin} />
          <circle cx="32" cy="46" r="32" fill={skin} />
          <path
            d="M0 44 Q4 8 32 8 Q62 8 64 48 Q74 78 54 84 Q54 46 32 42 Q10 46 0 44 Z"
            fill={deep}
          />
          <circle cx="62" cy="52" r="5" fill={skin} />
        </g>
        <path
          d="M258 176 Q352 128 456 176"
          fill="none"
          stroke={fuchsia}
          strokeWidth="2.5"
          opacity="0.45"
          strokeDasharray="1 8"
          strokeLinecap="round"
        />
        <Shine x={470} y={128} r={2.6} />
      </g>
    </svg>
  );
}

export function JourneyDiagram({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 900 300"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-full', className)}
    >
      <path
        d="M84 208 C200 96 300 268 450 186 C600 104 690 214 818 120"
        fill="none"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="2 12"
        opacity="0.45"
      />
      {/* node 1 — unit */}
      <g transform="translate(24 118) scale(1.12)">
        <circle cx="44" cy="78" r="58" fill="#FDE8D2" />
        <rect
          x="8"
          y="44"
          width="70"
          height="58"
          rx="8"
          fill={cream}
          stroke={ink}
          strokeWidth="3"
        />
        <path d="M43 46 V100" stroke={ink} strokeWidth="2.5" />
        <path
          d="M18 60 H36 M50 60 H68 M18 74 H36 M50 74 H68"
          stroke={ink}
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.55"
        />
      </g>
      {/* node 2 — scenario / table */}
      <g transform="translate(336 106) scale(1.14)">
        <circle cx="62" cy="86" r="66" fill="#E4D6F7" />
        <ellipse
          cx="62"
          cy="72"
          rx="54"
          ry="12"
          fill={cream}
          stroke={ink}
          strokeWidth="3"
        />
        <path
          d="M62 84 V132"
          stroke={ink}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M40 138 H84"
          stroke={ink}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx="46" cy="62" r="9" fill={fuchsia} />
        <circle cx="78" cy="62" r="6" fill={cobalt} />
      </g>
      {/* node 3 — activity / voice */}
      <g transform="translate(734 72) scale(1.12)">
        <circle cx="48" cy="76" r="60" fill="#D8F0E4" />
        <rect x="36" y="34" width="24" height="52" rx="12" fill={ink} />
        <path
          d="M24 70 Q24 102 48 102 Q72 102 72 70"
          fill="none"
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M48 100 V120 M34 122 H62"
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <Shine x={286} y={104} r={2.6} />
      <Shine x={676} y={210} r={2.2} />
    </svg>
  );
}

export function BrushUnderline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 300 26"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-full', className)}
      preserveAspectRatio="none"
    >
      <path
        d="M4 17 Q84 4 152 12 Q224 20 296 8"
        fill="none"
        stroke={fuchsia}
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function PlateRings({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 240"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto w-full', className)}
    >
      <circle
        cx="120"
        cy="120"
        r="106"
        fill="none"
        stroke={ink}
        strokeWidth="1.5"
        opacity="0.18"
      />
      <circle
        cx="120"
        cy="120"
        r="82"
        fill="none"
        stroke={fuchsia}
        strokeWidth="1.5"
        opacity="0.4"
        strokeDasharray="2 10"
      />
      <circle
        cx="120"
        cy="120"
        r="58"
        fill="none"
        stroke={cobalt}
        strokeWidth="1.5"
        opacity="0.28"
      />
    </svg>
  );
}
