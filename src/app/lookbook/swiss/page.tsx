import Link from "next/link";
import { DuotoneDefs } from "@/components/DuotoneDefs";
import styles from "./swiss.module.css";

type SlideNumber = 1 | 2 | 3;

function parseSlide(raw: string | string[] | undefined): SlideNumber {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === "2") return 2;
  if (val === "3") return 3;
  return 1;
}

const KYOTO_PLATES = [
  {
    frm: "01",
    subject: "Machiya Dusk, Shimogyo",
    timestamp: "03/05 · 18:42",
    coords: "35.01°N 135.77°E",
  },
  {
    frm: "02",
    subject: "Morning Ridge, Higashiyama",
    timestamp: "04/05 · 07:15",
    coords: "35.01°N 135.77°E",
  },
  {
    frm: "03",
    subject: "Warm Ceramic Cup",
    timestamp: "04/05 · 10:30",
    coords: "35.01°N 135.77°E",
  },
  {
    frm: "04",
    subject: "Pagoda & Distant Peak",
    timestamp: "05/05 · 13:18",
    coords: "35.01°N 135.77°E",
  },
  {
    frm: "05",
    subject: "Alpine Night Ridge",
    timestamp: "06/05 · 22:04",
    coords: "35.01°N 135.77°E",
  },
];

const TRANSIT_BANDS = [
  {
    id: "morning",
    window: "06:00–11:59",
    title: "MORNING DEPARTURES",
    sub: "03 FRAMES · TYO / SIN",
    clockClass: styles.clockActiveMorning,
    frames: [
      { src: "/demo-photos/14.jpg", time: "07:48", city: "TOKYO", alt: "Early morning commuter platform in Tokyo", pos: "center center" },
      { src: "/demo-photos/29.jpg", time: "08:38", city: "TOKYO", alt: "Moving train across steel tracks in Tokyo", pos: "center center" },
      { src: "/demo-photos/24.jpg", time: "09:42", city: "SINGAPORE", alt: "Coastal horizon line and calm morning surf in Singapore", pos: "center center" },
    ],
  },
  {
    id: "afternoon",
    window: "12:00–17:59",
    title: "AFTERNOON CROSSINGS",
    sub: "03 FRAMES · PEN / SIN",
    clockClass: styles.clockActiveAfternoon,
    frames: [
      { src: "/demo-photos/25.jpg", time: "16:05", city: "PENANG", alt: "Open boat hull gliding across bay water in Penang", pos: "center center" },
      { src: "/demo-photos/22.jpg", time: "17:12", city: "PENANG", alt: "Shoreline wave at sunset in Penang", pos: "center center" },
      { src: "/demo-photos/02.jpg", time: "17:45", city: "SINGAPORE", alt: "Singapore riverfront skyline at late afternoon", pos: "center center" },
    ],
  },
  {
    id: "night",
    window: "18:00–23:59",
    title: "NIGHT ARRIVALS",
    sub: "03 FRAMES · PEN / TYO",
    clockClass: styles.clockActiveNight,
    frames: [
      { src: "/demo-photos/32.jpg", time: "18:15", city: "PENANG", alt: "Deep blue ocean swell from deck rail at twilight in Penang", pos: "center 55%" },
      { src: "/demo-photos/11.jpg", time: "19:50", city: "TOKYO", alt: "Evening city intersection with neon reflections in Tokyo", pos: "center center" },
      { src: "/demo-photos/12.jpg", time: "21:18", city: "TOKYO", alt: "Narrow rain-dampened alley with glowing lanterns in Tokyo", pos: "center 40%" },
    ],
  },
] as const;

export default async function SwissLookbookPage({
  searchParams,
}: {
  searchParams: Promise<{ slide?: string | string[] }>;
}) {
  const resolvedParams = await searchParams;
  const activeSlide = parseSlide(resolvedParams.slide);

  return (
    <div className={styles.shell}>
      <DuotoneDefs />

      {/* Top Studio Bar */}
      <header className={styles.topbar}>
        <div className={styles.topbarLeft}>
          <Link href="/lookbook" className={styles.backLink}>
            ← Lookbook
          </Link>
          <span className={styles.topbarRule} aria-hidden="true" />
          <span className={styles.directionLabel}>
            Direction C · Swiss Photo Annual
          </span>
        </div>

        <nav className={styles.tabs} aria-label="Swiss Lookbook Slides">
          <Link
            href="/lookbook/swiss?slide=1"
            className={`${styles.tabLink} ${activeSlide === 1 ? styles.tabLinkActive : ""}`}
          >
            1. Cobalt Duotone Monograph
          </Link>
          <Link
            href="/lookbook/swiss?slide=2"
            className={`${styles.tabLink} ${activeSlide === 2 ? styles.tabLinkActive : ""}`}
          >
            2. Day-Clock Transit Index
          </Link>
          <Link
            href="/lookbook/swiss?slide=3"
            className={`${styles.tabLink} ${activeSlide === 3 ? styles.tabLinkActive : ""}`}
          >
            3. Studio Flat-Plan Wall
          </Link>
        </nav>
      </header>

      {/* Slide 1: Prussian Cobalt Duotone Monograph */}
      {activeSlide === 1 && (
        <main className={styles.stage}>
          <div className={styles.bookFrame}>
            <section className={styles.spreadPaper} aria-label="Prussian Cobalt Duotone Monograph">
              <div className={styles.spineGutter} aria-hidden="true" />

              {/* Left Page (P. 07) */}
              <div className={styles.cobaltLeft}>
                <div className={styles.swissHeaderBar}>
                  <span>PLATE IV · KYOTO · 03–06/05/26</span>
                  <span className={styles.swissSubtle}>TWO-INK MONOGRAPH</span>
                </div>

                <div className={styles.cobaltTitleRow}>
                  <h1 className={styles.cobaltDisplay}>KYOTO</h1>
                  <div className={styles.cobaltCoordStack}>
                    <span>35.01°N 135.77°E</span>
                    <span className={styles.swissSubtle}>PRUSSIAN COBALT / #0E2248</span>
                  </div>
                </div>

                <div className={styles.cobaltHeroWrap}>
                  <div className={styles.cobaltHeroImgBox}>
                    <img
                      src="/demo-photos/15.jpg"
                      alt="Wooden machiya street at dusk in Kyoto rendered in Prussian Cobalt duotone"
                      className={`${styles.coverImg} yz-duotone-cobalt`}
                    />
                  </div>
                  <div className={styles.plateCaptionRow}>
                    <span>(01) MACHIYA DUSK · SHIMOGYO-KU</span>
                    <span>03/05/26 · 18:42</span>
                  </div>
                </div>

                <div className={styles.exifTableWrap}>
                  <table className={styles.exifTable}>
                    <thead>
                      <tr>
                        <th>FRM</th>
                        <th>SUBJECT</th>
                        <th>TIMESTAMP</th>
                        <th className={styles.exifAlignRight}>COORDINATES</th>
                      </tr>
                    </thead>
                    <tbody>
                      {KYOTO_PLATES.map((row) => (
                        <tr key={row.frm}>
                          <td>{row.frm}</td>
                          <td>{row.subject}</td>
                          <td>{row.timestamp}</td>
                          <td className={styles.exifAlignRight}>{row.coords}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className={styles.pageFolioRow}>
                    <span>P. 07</span>
                    <span>CH. 04 · KYOTO ARCHIVE</span>
                  </div>
                </div>
              </div>

              {/* Right Page (P. 08) */}
              <div className={styles.cobaltRight}>
                <div className={styles.swissHeaderBar}>
                  <span>PLATES (02)—(05) · DUOTONE CONTACT</span>
                  <span className={styles.swissSubtle}>35MM EQUIV · ARCHIVAL</span>
                </div>

                <div className={styles.plateGrid}>
                  {/* (02) Bamboo */}
                  <figure className={styles.plateCellBamboo} style={{ margin: 0 }}>
                    <div className={styles.plateImgBamboo}>
                      <img
                        src="/demo-photos/16.jpg"
                        alt="Tall bamboo stalks filtering morning light in Kyoto"
                        className={`${styles.coverImg} yz-duotone-cobalt`}
                      />
                    </div>
                    <figcaption className={styles.plateCaptionRow}>
                      <span>(02) MORNING RIDGE</span>
                      <span>07:15</span>
                    </figcaption>
                  </figure>

                  {/* Top-Right Colophon + (03) Matcha */}
                  <div className={styles.plateColTopRight}>
                    <div className={styles.plateColophonNote}>
                      MIXED-LIGHT ROLL UNIFIED BY SINGLE-CHANNEL COBALT WASH (#0E2248 ON #FAF8F3)
                    </div>

                    <figure className={styles.plateCellMatcha} style={{ margin: 0 }}>
                      <div className={styles.plateImgMatcha}>
                        <img
                          src="/demo-photos/17.jpg"
                          alt="Whisked matcha tea in handmade ceramic bowl"
                          className={`${styles.coverImg} yz-duotone-cobalt`}
                        />
                      </div>
                      <figcaption className={styles.plateCaptionRow}>
                        <span>(03) CERAMIC CUP</span>
                        <span>10:30</span>
                      </figcaption>
                    </figure>
                  </div>

                  {/* (04) Shrine Colonnade */}
                  <figure className={styles.plateCellTorii} style={{ margin: 0 }}>
                    <div className={styles.plateImgTorii}>
                      <img
                        src="/demo-photos/18.jpg"
                        alt="Shrine torii colonnade in midday shadow"
                        className={`${styles.coverImg} yz-duotone-cobalt`}
                      />
                    </div>
                    <figcaption className={styles.plateCaptionRow}>
                      <span>(04) PAGODA VIEW</span>
                      <span>13:18</span>
                    </figcaption>
                  </figure>

                  {/* (05) Night Ridge */}
                  <figure className={styles.plateCellRidge} style={{ margin: 0 }}>
                    <div className={styles.plateImgRidge}>
                      <img
                        src="/demo-photos/33.jpg"
                        alt="Alpine ridge beneath clear night stars"
                        className={`${styles.coverImg} yz-duotone-cobalt`}
                      />
                    </div>
                    <figcaption className={styles.plateCaptionRow}>
                      <span>(05) NIGHT RIDGE · HIGASHIYAMA</span>
                      <span>22:04</span>
                    </figcaption>
                  </figure>
                </div>

                <div className={styles.pageFolioRow}>
                  <span>SERIES 01 · SPRING 2026</span>
                  <span>P. 08</span>
                </div>
              </div>
            </section>
          </div>
        </main>
      )}

      {/* Slide 2: Day-Clock Transit Timeline Spread */}
      {activeSlide === 2 && (
        <main className={styles.stage}>
          <div className={styles.bookFrame}>
            <section className={styles.spreadSky} aria-label="Day-Clock Transit Timeline Spread">
              <div className={styles.spineGutter} aria-hidden="true" />

              {/* Left Page (P. 13) */}
              <div className={styles.skyPageLeft}>
                <header className={styles.navyHeaderLeft}>
                  <div>
                    <div className={styles.navyOverline}>EXIF CHRONOLOGY · CHAPTER 07</div>
                    <h1 className={styles.navyDisplay}>DAY-CLOCK TRANSIT</h1>
                  </div>
                  <div className={styles.navyOverline}>P. 13</div>
                </header>

                <div className={styles.transitBands}>
                  {TRANSIT_BANDS.map((band) => {
                    const first = band.frames[0];
                    return (
                      <div key={band.id} className={styles.transitBandLeft}>
                        <div className={styles.bandIndexCol}>
                          <div>
                            <div className={styles.bandWindow}>{band.window}</div>
                            <h2 className={styles.bandTitle}>{band.title}</h2>
                          </div>
                          <div>
                            <div className={styles.clockTrack} aria-hidden="true">
                              <div className={band.clockClass} />
                            </div>
                            <div className={styles.bandSubMeta}>{band.sub}</div>
                          </div>
                        </div>

                        <figure className={styles.transitFrame} style={{ margin: 0 }}>
                          <div className={styles.transitPhotoBox}>
                            <img
                              src={first.src}
                              alt={first.alt}
                              className={styles.coverImg}
                              style={{ objectPosition: first.pos }}
                            />
                          </div>
                          <figcaption className={styles.transitMetaRow}>
                            <span className={styles.transitTime}>{first.time}</span>
                            <span className={styles.transitCity}>{first.city}</span>
                          </figcaption>
                        </figure>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Page (P. 14) */}
              <div className={styles.skyPageRight}>
                <header className={styles.navyHeaderRight}>
                  <div className={styles.navyRightMeta}>
                    <span className={styles.navyRightPrimary}>
                      06:00 — 23:59 · NINE TIMESTAMPS · THREE CITIES
                    </span>
                    <span className={styles.navyOverline}>
                      TOKYO · SINGAPORE · PENANG
                    </span>
                  </div>
                  <div className={styles.navyOverline}>P. 14</div>
                </header>

                <div className={styles.transitBands}>
                  {TRANSIT_BANDS.map((band) => (
                    <div key={band.id} className={styles.transitBandRight}>
                      {band.frames.slice(1).map((frame) => (
                        <figure key={frame.src} className={styles.transitFrame} style={{ margin: 0 }}>
                          <div className={styles.transitPhotoBox}>
                            <img
                              src={frame.src}
                              alt={frame.alt}
                              className={styles.coverImg}
                              style={{ objectPosition: frame.pos }}
                            />
                          </div>
                          <figcaption className={styles.transitMetaRow}>
                            <span className={styles.transitTime}>{frame.time}</span>
                            <span className={styles.transitCity}>{frame.city}</span>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </main>
      )}

      {/* Slide 3: Editorial Studio Flat-Plan Wall View */}
      {activeSlide === 3 && (
        <main className={styles.wallStage}>
          <div className={styles.wallContainer}>
            <header className={styles.wallHeader}>
              <div className={styles.wallTitleBlock}>
                <h1 className={styles.wallTitle}>STUDIO FLAT-PLAN WALL</h1>
                <span className={styles.wallSubtitle}>
                  ISSUE 01 / 2026 · 16 PAGES · 8 SPREADS · PACING & STOCK RHYTHM
                </span>
              </div>

              <div className={styles.stockLegend} aria-label="Paper Stock Key">
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} style={{ background: "#FAF8F3" }} />
                  Uncoated
                </span>
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} style={{ background: "#F2C938" }} />
                  Canary
                </span>
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} style={{ background: "#B8D8EB" }} />
                  Pale Sky
                </span>
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} style={{ background: "#D93829" }} />
                  Vermilion
                </span>
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} style={{ background: "#132238" }} />
                  Deep Navy
                </span>
              </div>
            </header>

            <section className={styles.flatGrid} aria-label="16-Page Flat-Plan Grid">
              {/* 1: 01-02 Cover + Contents */}
              <Link href="/lookbook/apartamento?slide=1" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#F5F0E6",
                      padding: "12px 10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayDark}`} style={{ fontSize: "14px" }}>
                      YEARZINE
                    </p>
                    <div style={{ width: "100%", height: "58%", overflow: "hidden", border: "1px solid rgba(22,21,19,0.2)" }}>
                      <img src="/demo-photos/32.jpg" alt="Cover ocean swell" className={styles.coverImg} />
                    </div>
                    <div className={styles.miniRuleLine} />
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#FAF8F3",
                      padding: "12px 10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayDark}`} style={{ fontSize: "13px" }}>
                      CONTENTS
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      <div className={styles.miniRuleLine} />
                      <div className={styles.miniRuleLine} />
                      <div style={{ height: "16px", overflow: "hidden" }}>
                        <img src="/demo-photos/15.jpg" alt="Contents strip" className={styles.coverImg} />
                      </div>
                      <div className={styles.miniRuleLine} />
                      <div className={styles.miniRuleLine} />
                      <div className={styles.miniRuleLine} />
                      <div className={styles.miniRuleLine} />
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 01–02 · COVER + CONTENTS</span>
                    <span>QUIET</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Warm Uncoated Stock · Monograph Intro</span>
                </div>
              </Link>

              {/* 2: 03-04 AUGUST (Canary Loud Opener) */}
              <Link href="/lookbook/popeye?slide=1" className={styles.flatCard}>
                <div className={styles.miniSpread} style={{ background: "#F2C938" }}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#F2C938",
                      padding: "10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayDark}`} style={{ fontSize: "24px" }}>
                      AUGUST
                    </p>
                    <div style={{ width: "100%", height: "64%", overflow: "hidden", border: "1px solid #141413" }}>
                      <img src="/demo-photos/26.jpg" alt="August night bistro" className={styles.coverImg} />
                    </div>
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#F2C938",
                      padding: "10px",
                      display: "grid",
                      gridTemplateRows: "1fr 1fr",
                      gap: "6px",
                    }}
                  >
                    <div style={{ overflow: "hidden", border: "1px solid #141413" }}>
                      <img src="/demo-photos/04.jpg" alt="Sunlit shophouse" className={styles.coverImg} />
                    </div>
                    <div style={{ overflow: "hidden", border: "1px solid #141413" }}>
                      <img src="/demo-photos/23.jpg" alt="Friends outdoors" className={styles.coverImg} />
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 03–04 · AUGUST</span>
                    <span>LOUD</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Canary Paper · Chapter Opener</span>
                </div>
              </Link>

              {/* 3: 05-06 Club Street Rain (Cross-Spine Editorial) */}
              <Link href="/lookbook/apartamento?slide=2" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div className={styles.miniCrossBleed}>
                    <div className={styles.miniCrossPhoto}>
                      <img src="/demo-photos/26.jpg" alt="Club Street cross-spine bleed" className={styles.coverImg} />
                    </div>
                    <div className={styles.miniCrossRight}>
                      <p className={`${styles.miniDisplay} ${styles.miniDisplayDark}`} style={{ fontSize: "13px" }}>
                        CLUB ST.
                      </p>
                      <div style={{ width: "68%", height: "48%", overflow: "hidden", alignSelf: "flex-end" }}>
                        <img src="/demo-photos/27.jpg" alt="Chili oil noodles" className={styles.coverImg} />
                      </div>
                      <div className={styles.miniRuleLine} />
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 05–06 · CLUB STREET RAIN</span>
                    <span>70 / 30</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Cross-Spine Bleed · Intimate Memory</span>
                </div>
              </Link>

              {/* 4: 07-08 KYOTO (Cobalt Duotone) */}
              <Link href="/lookbook/swiss?slide=1" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#FAF8F3",
                      padding: "10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayCobalt}`} style={{ fontSize: "18px" }}>
                      KYOTO
                    </p>
                    <div style={{ width: "100%", height: "54%", overflow: "hidden" }}>
                      <img src="/demo-photos/15.jpg" alt="Kyoto Cobalt hero" className={`${styles.coverImg} yz-duotone-cobalt`} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <div className={styles.miniRuleLine} style={{ background: "#0E2248" }} />
                      <div className={styles.miniRuleLine} style={{ background: "rgba(14,34,72,0.35)" }} />
                    </div>
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#FAF8F3",
                      padding: "10px",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gridTemplateRows: "1.1fr 0.9fr",
                      gap: "5px",
                    }}
                  >
                    <div style={{ overflow: "hidden" }}>
                      <img src="/demo-photos/16.jpg" alt="Bamboo" className={`${styles.coverImg} yz-duotone-cobalt`} />
                    </div>
                    <div style={{ overflow: "hidden" }}>
                      <img src="/demo-photos/17.jpg" alt="Matcha" className={`${styles.coverImg} yz-duotone-cobalt`} />
                    </div>
                    <div style={{ overflow: "hidden" }}>
                      <img src="/demo-photos/18.jpg" alt="Torii" className={`${styles.coverImg} yz-duotone-cobalt`} />
                    </div>
                    <div style={{ overflow: "hidden" }}>
                      <img src="/demo-photos/33.jpg" alt="Night ridge" className={`${styles.coverImg} yz-duotone-cobalt`} />
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 07–08 · KYOTO</span>
                    <span>DUOTONE</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Prussian Cobalt Wash · Swiss Grid</span>
                </div>
              </Link>

              {/* 5: 09-10 TASTIES (9-Grid Catalog) */}
              <Link href="/lookbook/popeye?slide=2" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#E8A6B4",
                      padding: "10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayDark}`} style={{ fontSize: "19px" }}>
                      TASTIES
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px", height: "62%" }}>
                      <div style={{ gridColumn: "1 / 3", overflow: "hidden" }}>
                        <img src="/demo-photos/05.jpg" alt="Broth noodles" className={styles.coverImg} />
                      </div>
                      <div style={{ overflow: "hidden" }}>
                        <img src="/demo-photos/01.jpg" alt="Coffee cup" className={styles.coverImg} />
                      </div>
                      <div style={{ overflow: "hidden" }}>
                        <img src="/demo-photos/03.jpg" alt="Sourdough" className={styles.coverImg} />
                      </div>
                    </div>
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#E8A6B4",
                      padding: "10px",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gridTemplateRows: "repeat(3, 1fr)",
                      gap: "4px",
                    }}
                  >
                    {["07.jpg", "09.jpg", "13.jpg", "21.jpg", "27.jpg", "30.jpg"].map((file) => (
                      <div key={file} style={{ overflow: "hidden" }}>
                        <img src={`/demo-photos/${file}`} alt="Food catalog item" className={styles.coverImg} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 09–10 · TASTIES</span>
                    <span>DENSE 9</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Rose Stock · 9-Grid Food Catalog</span>
                </div>
              </Link>

              {/* 6: 11-12 Valley Dusk (70% Paper Quiet) */}
              <Link href="/lookbook/apartamento?slide=3" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#FAF8F3",
                      padding: "18px 14px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      gap: "6px",
                    }}
                  >
                    <div style={{ width: "86%", aspectRatio: "3 / 2", margin: "0 auto", overflow: "hidden" }}>
                      <img src="/demo-photos/34.jpg" alt="Taipei valley river" className={styles.coverImg} />
                    </div>
                    <div className={styles.miniRuleLine} style={{ width: "86%", margin: "0 auto" }} />
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#FAF8F3",
                      padding: "14px 10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "flex-end",
                      gap: "6px",
                    }}
                  >
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px", height: "28%" }}>
                      <div style={{ overflow: "hidden" }}>
                        <img src="/demo-photos/08.jpg" alt="Window light" className={styles.coverImg} />
                      </div>
                      <div style={{ overflow: "hidden" }}>
                        <img src="/demo-photos/24.jpg" alt="Coastal surf" className={styles.coverImg} />
                      </div>
                      <div style={{ overflow: "hidden" }}>
                        <img src="/demo-photos/35.jpg" alt="Framed prints" className={styles.coverImg} />
                      </div>
                    </div>
                    <div className={styles.miniRuleLine} />
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 11–12 · VALLEY DUSK</span>
                    <span>70% AIR</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Quiet Breathing Spread · Negative Space</span>
                </div>
              </Link>

              {/* 7: 13-14 TRANSIT (Vermilion/Navy Opener) */}
              <Link href="/lookbook/swiss?slide=2" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#D93829",
                      padding: "10px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <p className={`${styles.miniDisplay} ${styles.miniDisplayLight}`} style={{ fontSize: "22px" }}>
                      TRANSIT
                    </p>
                    <div style={{ width: "100%", height: "62%", overflow: "hidden", border: "1px solid rgba(250,246,240,0.4)" }}>
                      <img src="/demo-photos/14.jpg" alt="Commuter platform" className={styles.coverImg} />
                    </div>
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#132238",
                      padding: "10px",
                      display: "grid",
                      gridTemplateRows: "1fr 1fr",
                      gap: "6px",
                    }}
                  >
                    <div style={{ overflow: "hidden", border: "1px solid rgba(184,216,235,0.35)" }}>
                      <img src="/demo-photos/29.jpg" alt="Moving train" className={styles.coverImg} />
                    </div>
                    <div style={{ overflow: "hidden", border: "1px solid rgba(184,216,235,0.35)" }}>
                      <img src="/demo-photos/11.jpg" alt="Night intersection" className={styles.coverImg} />
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 13–14 · TRANSIT</span>
                    <span>CLOCK</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Vermilion & Navy · Day-Clock Timeline</span>
                </div>
              </Link>

              {/* 8: 15-16 Harbor Twilight (Closing Quiet) */}
              <Link href="/lookbook/swiss?slide=2" className={styles.flatCard}>
                <div className={styles.miniSpread}>
                  <div className={styles.miniSpine} aria-hidden="true" />
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#B8D8EB",
                      padding: "18px 12px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                    }}
                  >
                    <div style={{ width: "84%", aspectRatio: "3 / 2", margin: "0 auto", overflow: "hidden" }}>
                      <img src="/demo-photos/22.jpg" alt="Penang twilight shore" className={styles.coverImg} />
                    </div>
                  </div>
                  <div
                    className={styles.miniPage}
                    style={{
                      background: "#B8D8EB",
                      padding: "14px 12px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ width: "68%", aspectRatio: "3 / 2", alignSelf: "flex-end", overflow: "hidden" }}>
                      <img src="/demo-photos/24.jpg" alt="Calm horizon" className={styles.coverImg} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <div className={styles.miniRuleLine} style={{ background: "#102131" }} />
                      <span
                        style={{
                          fontFamily: "var(--font-mono), monospace",
                          fontSize: "12px",
                          color: "#102131",
                        }}
                      >
                        FIN · 2026
                      </span>
                    </div>
                  </div>
                </div>
                <div className={styles.miniMeta}>
                  <div className={styles.miniMetaTop}>
                    <span>P. 15–16 · HARBOR TWILIGHT</span>
                    <span>CLOSE</span>
                  </div>
                  <span className={styles.miniMetaDesc}>Pale Sky Stock · Closing Colophon</span>
                </div>
              </Link>
            </section>
          </div>
        </main>
      )}
    </div>
  );
}
