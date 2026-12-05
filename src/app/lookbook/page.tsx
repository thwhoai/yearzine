import Link from "next/link";
import { DuotoneDefs } from "@/components/DuotoneDefs";

const DIRECTIONS = [
  {
    code: "DIRECTION A",
    title: "Tokyo Editorial Grid & Catalog",
    reference: "POPEYE / CASA BRUTUS",
    href: "/lookbook/popeye",
    stockBg: "#F2C938",
    stockInk: "#141413",
    stockLabel: "Canary & Rose Stock",
    summary:
      "Punchy condensed headlines, dense 9-photo visual catalogs, handwritten-energy sticker tags, and high-contrast editorial pacing.",
    slides: [
      { label: "1. Canary Chapter Opener", href: "/lookbook/popeye?slide=1" },
      { label: "2. 9-Grid Food Catalog", href: "/lookbook/popeye?slide=2" },
      { label: "3. City Field Notes", href: "/lookbook/popeye?slide=3" },
    ],
    photo: "/demo-photos/05.jpg",
    photoAlt: "Steaming broth noodles in Penang",
    duotone: false,
  },
  {
    code: "DIRECTION B",
    title: "Intimate Monograph & Bleed",
    reference: "APARTAMENTO / MACGUFFIN",
    href: "/lookbook/apartamento",
    stockBg: "#F5F0E6",
    stockInk: "#161513",
    stockLabel: "Uncoated Book Paper",
    summary:
      "Warm uncoated book margins, roman Newsreader typography, genuine 70/30 cross-spine photo bleeds, and 70% negative-space breathing spreads.",
    slides: [
      { label: "1. Monograph Cover", href: "/lookbook/apartamento?slide=1" },
      { label: "2. Cross-Spine 70/30 Memory", href: "/lookbook/apartamento?slide=2" },
      { label: "3. Quiet Breathing Spread", href: "/lookbook/apartamento?slide=3" },
    ],
    photo: "/demo-photos/26.jpg",
    photoAlt: "Warm glowing corner restaurant interior at night",
    duotone: false,
  },
  {
    code: "DIRECTION C",
    title: "Swiss Photo Annual & Flat-Plan",
    reference: "SWISS ARCHIVE / RISOGRAPH",
    href: "/lookbook/swiss",
    stockBg: "#B8D8EB",
    stockInk: "#102131",
    stockLabel: "Prussian Cobalt & Pale Sky",
    summary:
      "Deterministic Prussian Cobalt SVG duotones, hairline EXIF specification tables, chronological Day-Clock transit bands, and the 16-page Flat-Plan Wall.",
    slides: [
      { label: "1. Cobalt Duotone Monograph", href: "/lookbook/swiss?slide=1" },
      { label: "2. Day-Clock Transit Index", href: "/lookbook/swiss?slide=2" },
      { label: "3. Studio Flat-Plan Wall", href: "/lookbook/swiss?slide=3" },
    ],
    photo: "/demo-photos/15.jpg",
    photoAlt: "Kyoto wooden machiya street in Prussian Cobalt duotone",
    duotone: true,
  },
] as const;

export default function LookbookIndexPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#F6F3EC",
        color: "#161513",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <DuotoneDefs />

      <header
        style={{
          height: "44px",
          padding: "0 32px",
          background: "#EFEAE0",
          borderBottom: "1px solid #D8D0C1",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <span
            className="font-mono"
            style={{
              fontSize: "12px",
              fontWeight: 500,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            <Link href="/" style={{ color: "inherit", textDecoration: "none" }}>
              YEARZINE
            </Link>{" "}
            · ART DIRECTION LOOKBOOK
          </span>
        </div>
        <span
          className="font-mono"
          style={{
            fontSize: "12px",
            color: "#575248",
            letterSpacing: "0.05em",
          }}
        >
          THREE VISUAL DIRECTIONS · NINE SPECIMEN SPREADS
        </span>
      </header>

      <main
        style={{
          width: "100%",
          maxWidth: "1240px",
          margin: "0 auto",
          padding: "40px 32px 56px",
          flex: 1,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: "24px",
            paddingBottom: "24px",
            borderBottom: "1px solid #161513",
          }}
        >
          <div>
            <div
              className="font-mono"
              style={{
                fontSize: "12px",
                color: "#575248",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                marginBottom: "8px",
              }}
            >
              ISSUE 01 / 2026 · PRINT SYSTEM STUDY
            </div>
            <h1
              className="font-display"
              style={{
                margin: 0,
                fontSize: "52px",
                fontWeight: 800,
                lineHeight: 0.92,
                letterSpacing: "-0.015em",
                textTransform: "uppercase",
              }}
            >
              EDITORIAL LOOKBOOK INDEX
            </h1>
          </div>

          <p
            style={{
              margin: 0,
              maxWidth: "380px",
              fontSize: "13px",
              lineHeight: 1.5,
              color: "#3F3B33",
            }}
          >
            Three print-first layout grammars tested against Yearzine’s real
            36-frame camera roll before locking our production spread templates.
          </p>
        </div>

        <section
          aria-label="Visual Directions"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            borderBottom: "1px solid #D8D0C1",
          }}
        >
          {DIRECTIONS.map((dir, index) => (
            <article
              key={dir.code}
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "28px 24px",
                borderRight: index < 2 ? "1px solid #D8D0C1" : "none",
                background: "#FAF8F3",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingBottom: "10px",
                    borderBottom: "1px solid #161513",
                    marginBottom: "16px",
                  }}
                >
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      fontWeight: 500,
                      letterSpacing: "0.06em",
                    }}
                  >
                    {dir.code}
                  </span>
                  <span
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      color: "#575248",
                    }}
                  >
                    {dir.reference}
                  </span>
                </div>

                <Link
                  href={dir.href}
                  style={{
                    display: "block",
                    aspectRatio: "3 / 2",
                    overflow: "hidden",
                    border: "1px solid rgba(22, 21, 19, 0.2)",
                    marginBottom: "16px",
                    background: dir.stockBg,
                  }}
                >
                  <img
                    src={dir.photo}
                    alt={dir.photoAlt}
                    className={dir.duotone ? "yz-duotone-cobalt" : undefined}
                    style={{
                      display: "block",
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                </Link>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginBottom: "8px",
                  }}
                >
                  <span
                    style={{
                      width: "12px",
                      height: "12px",
                      background: dir.stockBg,
                      border: "1px solid rgba(22, 21, 19, 0.35)",
                      display: "inline-block",
                    }}
                  />
                  <span
                    className="font-mono"
                    style={{ fontSize: "12px", color: "#575248" }}
                  >
                    {dir.stockLabel}
                  </span>
                </div>

                <h2
                  className="font-display"
                  style={{
                    margin: "0 0 10px",
                    fontSize: "28px",
                    fontWeight: 800,
                    lineHeight: 0.96,
                    textTransform: "uppercase",
                  }}
                >
                  <Link
                    href={dir.href}
                    style={{ color: "#161513", textDecoration: "none" }}
                  >
                    {dir.title}
                  </Link>
                </h2>

                <p
                  style={{
                    margin: "0 0 20px",
                    fontSize: "13px",
                    lineHeight: 1.5,
                    color: "#3F3B33",
                  }}
                >
                  {dir.summary}
                </p>
              </div>

              <div
                style={{
                  borderTop: "1px solid #D8D0C1",
                  paddingTop: "12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                {dir.slides.map((s) => (
                  <Link
                    key={s.href}
                    href={s.href}
                    className="font-mono"
                    style={{
                      fontSize: "12px",
                      color: "#161513",
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "4px 0",
                      borderBottom: "1px solid rgba(216, 208, 193, 0.6)",
                    }}
                  >
                    <span>{s.label}</span>
                    <span>→</span>
                  </Link>
                ))}

                <Link
                  href={dir.href}
                  className="font-mono"
                  style={{
                    marginTop: "8px",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "9px 12px",
                    background: "#161513",
                    color: "#F6F3EC",
                    fontSize: "12px",
                    fontWeight: 500,
                    textDecoration: "none",
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                  }}
                >
                  <span>Open {dir.code}</span>
                  <span>→</span>
                </Link>
              </div>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
