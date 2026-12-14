// 2 — HOLO WIREFRAME Interactive Anatomical Body Scanner SVG
// Strict #000000/#0A0A0E + Violet #A855F7/#C084FC + Crimson #EF4444 palette, zero shadows, filesystem-backed.

import React, { useId, useState } from 'react'
import type { BodyZone } from './types'

export interface AnatomicalScannerSvgProps {
  selectedZones: BodyZone[]
  onToggleZone: (zone: BodyZone) => void
  compact?: boolean
}

const SCANNER_MONO =
  "var(--font-mono, var(--dlab-mono, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace))"

interface JointPoint {
  cx: number
  cy: number
  sideLabel: string
}

interface ZoneSpec {
  zone: BodyZone
  label: string
  posterior?: boolean
  points: readonly JointPoint[]
  calloutSide: 'left' | 'right'
  calloutY: number
  anchorPoint: { x: number; y: number }
  elbowX: number
}

const ZONE_SPECS: readonly ZoneSpec[] = [
  {
    zone: 'shoulders',
    label: 'SHOULDERS',
    points: [
      { cx: 142, cy: 108, sideLabel: 'Right shoulder' },
      { cx: 238, cy: 108, sideLabel: 'Left shoulder' },
    ],
    calloutSide: 'left',
    calloutY: 86,
    anchorPoint: { x: 142, y: 108 },
    elbowX: 94,
  },
  {
    zone: 'elbows',
    label: 'ELBOWS',
    points: [
      { cx: 125, cy: 162, sideLabel: 'Right elbow' },
      { cx: 255, cy: 162, sideLabel: 'Left elbow' },
    ],
    calloutSide: 'left',
    calloutY: 152,
    anchorPoint: { x: 125, y: 162 },
    elbowX: 84,
  },
  {
    zone: 'lower_back',
    label: 'LOWER BACK',
    posterior: true,
    points: [{ cx: 190, cy: 174, sideLabel: 'Lower back / lumbar spine' }],
    calloutSide: 'right',
    calloutY: 134,
    anchorPoint: { x: 190, y: 174 },
    elbowX: 282,
  },
  {
    zone: 'wrists',
    label: 'WRISTS',
    points: [
      { cx: 112, cy: 206, sideLabel: 'Right wrist' },
      { cx: 268, cy: 206, sideLabel: 'Left wrist' },
    ],
    calloutSide: 'right',
    calloutY: 206,
    anchorPoint: { x: 268, y: 206 },
    elbowX: 294,
  },
  {
    zone: 'hand_callus',
    label: 'HAND CALLUS',
    points: [
      { cx: 106, cy: 224, sideLabel: 'Right hand callus' },
      { cx: 274, cy: 224, sideLabel: 'Left hand callus' },
    ],
    calloutSide: 'left',
    calloutY: 232,
    anchorPoint: { x: 106, y: 224 },
    elbowX: 88,
  },
  {
    zone: 'hamstrings',
    label: 'HAMSTRINGS',
    posterior: true,
    points: [
      { cx: 165, cy: 264, sideLabel: 'Right hamstring (posterior thigh)' },
      { cx: 215, cy: 264, sideLabel: 'Left hamstring (posterior thigh)' },
    ],
    calloutSide: 'left',
    calloutY: 286,
    anchorPoint: { x: 165, y: 264 },
    elbowX: 98,
  },
  {
    zone: 'knees',
    label: 'KNEES',
    points: [
      { cx: 164, cy: 304, sideLabel: 'Right knee' },
      { cx: 216, cy: 304, sideLabel: 'Left knee' },
    ],
    calloutSide: 'right',
    calloutY: 304,
    anchorPoint: { x: 216, y: 304 },
    elbowX: 292,
  },
  {
    zone: 'ankles',
    label: 'ANKLES',
    points: [
      { cx: 162, cy: 376, sideLabel: 'Right ankle' },
      { cx: 218, cy: 376, sideLabel: 'Left ankle' },
    ],
    calloutSide: 'left',
    calloutY: 376,
    anchorPoint: { x: 162, y: 376 },
    elbowX: 96,
  },
]

// ---------------------------------------------------------------------------
// Component Styles
// ---------------------------------------------------------------------------

const SCANNER_CSS = `
@keyframes holoScanSweep {
  0% {
    transform: translateY(20px);
    opacity: 0;
  }
  12% {
    opacity: 0.45;
  }
  88% {
    opacity: 0.45;
  }
  100% {
    transform: translateY(390px);
    opacity: 0;
  }
}

@keyframes holoZonePulse {
  0%, 100% {
    opacity: 0.88;
    transform: scale(1);
  }
  50% {
    opacity: 0.42;
    transform: scale(1.16);
  }
}

.holo-scan-line {
  animation: holoScanSweep 4.8s linear infinite;
}

.holo-zone-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: holoZonePulse 1.8s ease-in-out infinite;
}
`

const FACET_POLYGONS: ReadonlyArray<{ points: string; fillOpacity?: number }> = [
  // Head & Neck
  { points: '190,32 177,42 190,50', fillOpacity: 0.05 },
  { points: '190,32 203,42 190,50', fillOpacity: 0.08 },
  { points: '177,42 176,58 190,50', fillOpacity: 0.04 },
  { points: '203,42 204,58 190,50', fillOpacity: 0.06 },
  { points: '176,58 182,72 190,77 190,50', fillOpacity: 0.05 },
  { points: '204,58 198,72 190,77 190,50', fillOpacity: 0.07 },
  { points: '182,72 180,88 190,96 190,77', fillOpacity: 0.04 },
  { points: '198,72 200,88 190,96 190,77', fillOpacity: 0.06 },

  // Trapezius & Upper Torso
  { points: '180,88 162,94 144,106 190,96', fillOpacity: 0.05 },
  { points: '200,88 218,94 236,106 190,96', fillOpacity: 0.07 },
  { points: '144,106 154,130 190,122 190,96', fillOpacity: 0.06 },
  { points: '236,106 226,130 190,122 190,96', fillOpacity: 0.08 },

  // Ribcage & Core
  { points: '154,130 156,152 190,146 190,122', fillOpacity: 0.04 },
  { points: '226,130 224,152 190,146 190,122', fillOpacity: 0.06 },
  { points: '156,152 162,174 190,174 190,146', fillOpacity: 0.05 },
  { points: '224,152 218,174 190,174 190,146', fillOpacity: 0.07 },

  // Pelvis
  { points: '162,174 154,198 186,216 190,174', fillOpacity: 0.06 },
  { points: '218,174 226,198 194,216 190,174', fillOpacity: 0.08 },
  { points: '190,174 186,216 190,208 194,216', fillOpacity: 0.05 },

  // Left Arm (viewer left)
  { points: '144,106 138,124 146,144 154,130', fillOpacity: 0.05 },
  { points: '138,124 130,140 120,162 133,164 146,144', fillOpacity: 0.06 },
  { points: '120,162 113,186 112,206 125,188 133,164', fillOpacity: 0.05 },
  { points: '112,206 102,224 104,238 113,228 117,214', fillOpacity: 0.06 },

  // Right Arm (viewer right)
  { points: '236,106 242,124 234,144 226,130', fillOpacity: 0.07 },
  { points: '242,124 250,140 260,162 247,164 234,144', fillOpacity: 0.08 },
  { points: '260,162 267,186 268,206 255,188 247,164', fillOpacity: 0.06 },
  { points: '268,206 278,224 276,238 267,228 263,214', fillOpacity: 0.07 },

  // Left Leg (viewer left)
  { points: '154,198 152,258 165,264 186,216', fillOpacity: 0.05 },
  { points: '186,216 165,264 178,260', fillOpacity: 0.07 },
  { points: '152,258 156,304 164,296 165,264', fillOpacity: 0.04 },
  { points: '178,260 172,304 164,296 165,264', fillOpacity: 0.06 },
  { points: '156,304 164,312 172,304 164,296', fillOpacity: 0.09 },
  { points: '156,304 153,342 162,376 164,312', fillOpacity: 0.05 },
  { points: '172,304 171,342 162,376 164,312', fillOpacity: 0.07 },
  { points: '162,376 151,396 171,396', fillOpacity: 0.06 },

  // Right Leg (viewer right)
  { points: '226,198 228,258 215,264 194,216', fillOpacity: 0.07 },
  { points: '194,216 215,264 202,260', fillOpacity: 0.05 },
  { points: '228,258 224,304 216,296 215,264', fillOpacity: 0.06 },
  { points: '202,260 208,304 216,296 215,264', fillOpacity: 0.04 },
  { points: '208,304 216,312 224,304 216,296', fillOpacity: 0.09 },
  { points: '224,304 227,342 218,376 216,312', fillOpacity: 0.07 },
  { points: '208,304 209,342 218,376 216,312', fillOpacity: 0.05 },
  { points: '218,376 209,396 229,396', fillOpacity: 0.06 },
]

export const AnatomicalScannerSvg: React.FC<AnatomicalScannerSvgProps> = ({
  selectedZones,
  onToggleZone,
  compact = false,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const minorGridId = `holo-grid-minor-${uid}`
  const majorGridId = `holo-grid-major-${uid}`
  const crimsonGlowId = `holo-crimson-glow-${uid}`

  const [hoveredZone, setHoveredZone] = useState<BodyZone | null>(null)

  const handleZoneKeyDown = (
    event: React.KeyboardEvent<SVGGElement>,
    zone: BodyZone,
  ): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onToggleZone(zone)
    }
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        background: '#000000',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '2px',
        padding: compact ? '6px' : '10px',
        fontFamily: SCANNER_MONO,
      }}
    >
      <style>{SCANNER_CSS}</style>

      <svg
        viewBox="0 0 380 440"
        role="group"
        aria-label="Interactive anatomical wireframe scanner for selecting injured or loaded body zones"
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          maxHeight: compact ? '310px' : '430px',
          background: '#0A0A0E',
        }}
      >
        <title>Anatomical Body Scan v2.0</title>
        <defs>
          <pattern id={minorGridId} width="16" height="16" patternUnits="userSpaceOnUse">
            <path
              d="M 16 0 L 0 0 0 16"
              fill="none"
              stroke="rgba(168, 85, 247, 0.07)"
              strokeWidth="0.6"
            />
          </pattern>
          <pattern id={majorGridId} width="64" height="64" patternUnits="userSpaceOnUse">
            <rect width="64" height="64" fill={`url(#${minorGridId})`} />
            <path
              d="M 64 0 L 0 0 0 64"
              fill="none"
              stroke="rgba(255, 255, 255, 0.05)"
              strokeWidth="0.8"
            />
          </pattern>
          <filter id={crimsonGlowId} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Blueprint coordinate grid */}
        <rect x="0" y="0" width="380" height="440" fill={`url(#${majorGridId})`} />

        {/* Subtle frame border & corner registration brackets */}
        <rect
          x="6"
          y="6"
          width="368"
          height="428"
          fill="none"
          stroke="rgba(255, 255, 255, 0.06)"
          strokeWidth="1"
        />
        <path
          d="M 6 20 L 6 6 L 20 6 M 360 6 L 374 6 L 374 20 M 6 420 L 6 434 L 20 434 M 360 434 L 374 434 L 374 420"
          fill="none"
          stroke="#A855F7"
          strokeOpacity="0.55"
          strokeWidth="1.25"
        />

        {/* Center vertical & pelvic reference axes */}
        <line
          x1="190"
          y1="20"
          x2="190"
          y2="404"
          stroke="rgba(192, 132, 252, 0.16)"
          strokeWidth="0.8"
          strokeDasharray="3 4"
        />
        <line
          x1="112"
          y1="174"
          x2="268"
          y2="174"
          stroke="rgba(255, 255, 255, 0.05)"
          strokeWidth="0.7"
          strokeDasharray="2 4"
        />

        {/* Subtle horizontal holo scanline */}
        <line
          x1="88"
          y1="0"
          x2="292"
          y2="0"
          stroke="#C084FC"
          strokeOpacity="0.35"
          strokeWidth="1"
          className="holo-scan-line"
        />

        {/* Faceted wireframe silhouette */}
        <g aria-hidden="true">
          {FACET_POLYGONS.map((poly, idx) => (
            <polygon
              key={idx}
              points={poly.points}
              fill={`rgba(168, 85, 247, ${poly.fillOpacity ?? 0.05})`}
              stroke="#A855F7"
              strokeOpacity="0.46"
              strokeWidth="0.85"
              strokeLinejoin="round"
            />
          ))}

          {/* Spine & clavicle internal structural highlights */}
          <polyline
            points="190,77 190,96 190,122 190,146 190,174 190,208"
            fill="none"
            stroke="#C084FC"
            strokeOpacity="0.5"
            strokeWidth="1"
          />
          <polyline
            points="144,106 190,96 236,106"
            fill="none"
            stroke="#C084FC"
            strokeOpacity="0.6"
            strokeWidth="1.1"
          />
        </g>

        {/* Technical callout leader lines & uppercase labels outside silhouette */}
        {ZONE_SPECS.map((spec) => {
          const isSelected = selectedZones.includes(spec.zone)
          const isHovered = hoveredZone === spec.zone
          if (!isSelected && !isHovered) return null

          const isLeft = spec.calloutSide === 'left'
          const labelX = isLeft ? 14 : 366
          const textAnchor = isLeft ? 'start' : 'end'
          const lineEndX = isLeft ? spec.elbowX - 4 : spec.elbowX + 4
          const color = isSelected ? '#EF4444' : '#C084FC'
          const linePoints = `${spec.anchorPoint.x},${spec.anchorPoint.y} ${spec.elbowX},${spec.calloutY} ${lineEndX},${spec.calloutY}`

          return (
            <g key={`callout-${spec.zone}`} style={{ pointerEvents: 'none' }}>
              <polyline
                points={linePoints}
                fill="none"
                stroke={color}
                strokeWidth={isSelected ? '1.2' : '0.9'}
                strokeOpacity={isSelected ? '0.92' : '0.68'}
                strokeDasharray={isSelected ? undefined : '2 2'}
              />
              <circle cx={lineEndX} cy={spec.calloutY} r="2" fill={color} />
              <text
                x={labelX}
                y={spec.calloutY - 5}
                textAnchor={textAnchor}
                fill={color}
                fontSize="8.5"
                fontWeight="600"
                fontFamily={SCANNER_MONO}
                letterSpacing="0.08em"
              >
                {spec.label}
              </text>
              <text
                x={labelX}
                y={spec.calloutY + 7}
                textAnchor={textAnchor}
                fill={isSelected ? '#F4F4F6' : '#9CA3AF'}
                fontSize="7"
                fontFamily={SCANNER_MONO}
                letterSpacing="0.06em"
              >
                {isSelected ? 'FLAGGED' : 'CLICK TO FLAG'}
              </text>
            </g>
          )
        })}

        {/* Interactive joint / zone nodes */}
        {ZONE_SPECS.map((spec) => {
          const isSelected = selectedZones.includes(spec.zone)
          const isHovered = hoveredZone === spec.zone

          return (
            <g
              key={spec.zone}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${spec.label}${isSelected ? ' (flagged)' : ''}`}
              onClick={() => onToggleZone(spec.zone)}
              onKeyDown={(e) => handleZoneKeyDown(e, spec.zone)}
              onMouseEnter={() => setHoveredZone(spec.zone)}
              onMouseLeave={() => setHoveredZone((prev) => (prev === spec.zone ? null : prev))}
              onFocus={() => setHoveredZone(spec.zone)}
              onBlur={() => setHoveredZone((prev) => (prev === spec.zone ? null : prev))}
              style={{ cursor: 'pointer', outline: 'none' }}
            >
              {spec.points.map((pt, idx) => (
                <g key={`${spec.zone}-${idx}`}>
                  {/* Soft outer ring */}
                  {isSelected ? (
                    <>
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r="10"
                        fill="rgba(239, 68, 68, 0.16)"
                        stroke="#EF4444"
                        strokeWidth="1.25"
                        filter={`url(#${crimsonGlowId})`}
                        className="holo-zone-pulse"
                      />
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r="4.2"
                        fill="#EF4444"
                        stroke="#0A0A0E"
                        strokeWidth="1.1"
                        filter={`url(#${crimsonGlowId})`}
                      />
                    </>
                  ) : (
                    <>
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r={isHovered ? 8.5 : 7}
                        fill={
                          isHovered
                            ? 'rgba(192, 132, 252, 0.22)'
                            : 'rgba(168, 85, 247, 0.14)'
                        }
                        stroke={isHovered ? '#C084FC' : 'rgba(168, 85, 247, 0.45)'}
                        strokeWidth="1"
                        strokeDasharray={spec.posterior ? '2 2' : undefined}
                      />
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r={isHovered ? 3.5 : 2.8}
                        fill={isHovered ? '#C084FC' : '#A855F7'}
                        stroke="#0A0A0E"
                        strokeWidth="0.9"
                      />
                    </>
                  )}

                  {/* Accessible 16px hit target */}
                  <circle cx={pt.cx} cy={pt.cy} r="16" fill="transparent">
                    <title>{`${pt.sideLabel} — ${spec.label}`}</title>
                  </circle>
                </g>
              ))}
            </g>
          )
        })}

        {/* Bottom technical blueprint caption inside frame */}
        <line
          x1="14"
          y1="412"
          x2="366"
          y2="412"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth="1"
        />
        <text
          x="16"
          y="426"
          textAnchor="start"
          fill="#9CA3AF"
          fontSize="8.5"
          fontFamily={SCANNER_MONO}
          letterSpacing="0.08em"
        >
          MODEL: GAM_BODY_SCAN v2.0
        </text>
        <text
          x="364"
          y="426"
          textAnchor="end"
          fill={selectedZones.length > 0 ? '#EF4444' : '#52525B'}
          fontSize="8.5"
          fontFamily={SCANNER_MONO}
          letterSpacing="0.08em"
        >
          {selectedZones.length > 0
            ? `FLAGGED: ${selectedZones.length}`
            : 'STATUS: NOMINAL'}
        </text>
      </svg>
    </div>
  )
}
