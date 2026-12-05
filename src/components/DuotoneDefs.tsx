"use client";

/**
 * Deterministic SVG <feColorMatrix> + <feComponentTransfer> print filters.
 *
 * Included once inside the Studio viewer and once inside /print/[sessionId]
 * so mixed camera-roll photos unify into coherent archival print washes
 * (and subtle 50% Portra 400 grading on iPhone frames) without modifying
 * original JPEG files.
 */
export function DuotoneDefs() {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
      <defs>
        {/* Subtle 50% Kodak Portra 400 grade for iPhone frames */}
        <filter id="yz-film-portra50" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.96 0.04 0.00 0 0
                    0.02 0.95 0.03 0 0
                    0.02 0.04 0.94 0 0
                    0    0    0    1 0"
          />
          <feComponentTransfer>
            <feFuncR
              type="table"
              tableValues="0.024 0.258 0.515 0.768 0.988"
            />
            <feFuncG
              type="table"
              tableValues="0.018 0.250 0.505 0.758 0.980"
            />
            <feFuncB
              type="table"
              tableValues="0.026 0.246 0.486 0.728 0.946"
            />
          </feComponentTransfer>
        </filter>

        {/* Cobalt: deep archival navy (#0E2248) -> warm paper (#F7F4EC) */}
        <filter id="yz-duotone-cobalt" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0     0     0     1 0"
          />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.055 0.969" />
            <feFuncG type="table" tableValues="0.133 0.957" />
            <feFuncB type="table" tableValues="0.282 0.925" />
          </feComponentTransfer>
        </filter>

        {/* Olive: deep moss (#1F2D1A) -> warm paper (#F5F2E8) */}
        <filter id="yz-duotone-olive" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0     0     0     1 0"
          />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.122 0.961" />
            <feFuncG type="table" tableValues="0.176 0.949" />
            <feFuncB type="table" tableValues="0.102 0.910" />
          </feComponentTransfer>
        </filter>

        {/* Terracotta: burnt umber (#4A1E12) -> warm cream (#FAF3EA) */}
        <filter id="yz-duotone-terracotta" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0     0     0     1 0"
          />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.290 0.980" />
            <feFuncG type="table" tableValues="0.118 0.953" />
            <feFuncB type="table" tableValues="0.071 0.918" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
