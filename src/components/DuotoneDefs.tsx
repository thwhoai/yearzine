"use client";

/**
 * Deterministic SVG <feColorMatrix> + <feComponentTransfer> duotone filters.
 *
 * Included once inside the Studio viewer and once inside /print/[sessionId]
 * so mixed camera-roll photos unify into coherent archival print washes
 * without modifying original JPEG files.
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
