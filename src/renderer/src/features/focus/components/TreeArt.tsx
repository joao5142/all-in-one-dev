import type { treeStage } from '../lib/focus-logic'

type Stage = ReturnType<typeof treeStage>

/** Árvore desenhada em SVG; cresce do estágio 0 (semente) ao 4. */
export function TreeArt({
  stage,
  size = 160,
  dead = false,
}: {
  stage: Stage
  size?: number
  dead?: boolean
}) {
  const leaf = dead ? '#78716c' : '#34d399'
  const leaf2 = dead ? '#57534e' : '#22d3ee'
  const leaf3 = dead ? '#44403c' : '#a78bfa'
  return (
    <svg
      role="img"
      aria-label={dead ? 'Árvore morta' : `Árvore, estágio ${stage} de 4`}
      width={size}
      height={size}
      viewBox="0 0 200 200"
    >
      <ellipse cx="100" cy="172" rx="56" ry="8" fill="#3a2418" opacity="0.7" />
      {stage === 0 && <circle cx="100" cy="166" r="6" fill="#a78bfa" />}
      {stage === 1 && (
        <g>
          <path
            d="M100 170 Q100 150 100 140"
            stroke={leaf}
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cx="92" cy="142" rx="8" ry="5" fill={leaf} transform="rotate(-30 92 142)" />
          <ellipse cx="108" cy="142" rx="8" ry="5" fill={leaf} transform="rotate(30 108 142)" />
        </g>
      )}
      {stage === 2 && (
        <g>
          <path d="M100 170 L100 110" stroke="#7c4a2d" strokeWidth="5" strokeLinecap="round" />
          <circle cx="100" cy="105" r="22" fill={leaf} />
          <circle cx="88" cy="115" r="16" fill={leaf2} opacity="0.85" />
          <circle cx="112" cy="115" r="16" fill={leaf2} opacity="0.85" />
        </g>
      )}
      {stage === 3 && (
        <g>
          <path d="M100 170 L100 95" stroke="#7c4a2d" strokeWidth="7" strokeLinecap="round" />
          <circle cx="100" cy="85" r="32" fill={leaf} />
          <circle cx="78" cy="95" r="22" fill={leaf2} opacity="0.9" />
          <circle cx="122" cy="95" r="22" fill={leaf2} opacity="0.9" />
          <circle cx="100" cy="70" r="20" fill={leaf3} opacity="0.5" />
        </g>
      )}
      {stage === 4 && (
        <g>
          <path d="M100 172 L100 80" stroke="#7c4a2d" strokeWidth="9" strokeLinecap="round" />
          <path
            d="M100 130 Q120 120 130 105"
            stroke="#7c4a2d"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M100 110 Q80 100 70 85"
            stroke="#7c4a2d"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="100" cy="65" r="38" fill={leaf} />
          <circle cx="70" cy="80" r="26" fill={leaf2} opacity="0.9" />
          <circle cx="130" cy="80" r="26" fill={leaf2} opacity="0.9" />
          <circle cx="100" cy="45" r="22" fill={leaf3} opacity="0.6" />
          {!dead && <circle cx="115" cy="55" r="12" fill="#f472b6" opacity="0.5" />}
          {!dead && <circle cx="85" cy="55" r="12" fill="#fbbf24" opacity="0.5" />}
        </g>
      )}
    </svg>
  )
}
