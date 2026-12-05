import Link from "next/link";
import styles from "./popeye.module.css";

type SlideNumber = 1 | 2 | 3;

interface ContentsChapter {
  folio: string;
  title: string;
  date: string;
  image: string;
  alt: string;
}

interface ContractRow {
  label: string;
  value: string;
}

interface SummerFrame {
  id: string;
  image: string;
  alt: string;
  legend: string;
  variant: "proofTall" | "proofOffsetDown" | "proofSquare" | "proofWide";
}

interface TastiesEntry {
  id: string;
  image: string;
  alt: string;
  meta: string;
  dish: string;
}

const SLIDE_TABS: { id: SlideNumber; label: string }[] = [
  { id: 1, label: "1. Cover + Contents" },
  { id: 2, label: "2. Canary Chapter Opener" },
  { id: 3, label: "3. Tasties 9-Grid" },
];

const CONTENTS_CHAPTERS: ContentsChapter[] = [
  {
    folio: "P. 03",
    title: "Penang Summer Surf & Crossing",
    date: "11–24/07/26 · PENANG",
    image: "/demo-photos/22.jpg",
    alt: "Pastel shoreline wave rolling onto bright sand at sunset",
  },
  {
    folio: "P. 05",
    title: "Kyoto Machiya & Bamboo Light",
    date: "03–06/05/26 · KYOTO",
    image: "/demo-photos/15.jpg",
    alt: "Wooden machiya street at dusk with warm lanterns",
  },
  {
    folio: "P. 09",
    title: "Tasties: Nine Meals Worth Keeping",
    date: "JAN–NOV 2026 · FIVE CITIES",
    image: "/demo-photos/05.jpg",
    alt: "Steaming bowl of broth noodles with chopsticks and soft egg",
  },
  {
    folio: "P. 13",
    title: "August: Corner Table After Rain",
    date: "14–23/08/26 · SINGAPORE",
    image: "/demo-photos/26.jpg",
    alt: "Warm glowing corner restaurant interior seen through glass at night",
  },
  {
    folio: "P. 19",
    title: "Ferry Deck Swell at Twilight",
    date: "02–18/10/26 · PENANG",
    image: "/demo-photos/32.jpg",
    alt: "Deep blue ocean swell and white foam from deck rail at twilight",
  },
  {
    folio: "P. 25",
    title: "Taipei Valley River at Dusk",
    date: "08–28/11/26 · TAIPEI",
    image: "/demo-photos/34.jpg",
    alt: "Wide still valley river reflecting pale late-afternoon sky",
  },
];

const DIRECTION_CONTRACT: ContractRow[] = [
  {
    label: "DIRECTION",
    value: "A · TOKYO MOOK (POPEYE & CASA BRUTUS)",
  },
  {
    label: "DISPLAY / BODY",
    value: "BARLOW CONDENSED 800 · INSTRUMENT SANS",
  },
  {
    label: "SPEC / INDEX",
    value: "IBM PLEX MONO TABULAR · EXIF LOGGED",
  },
  {
    label: "PAPER / INK",
    value: "UNCOATED #FAF8F3 · CANARY #F2C938",
  },
  {
    label: "TRIM / BINDING",
    value: "2026 ARCHIVE EDITION · 32 PLATES",
  },
];

const SUMMER_FRAMES: SummerFrame[] = [
  {
    id: "(01)",
    image: "/demo-photos/22.jpg",
    alt: "Wide pastel shoreline wave rolling onto bright sand at sunset",
    legend: "(01) 11/07 Penang — Sunset surf across low-tide sandbar",
    variant: "proofTall",
  },
  {
    id: "(02)",
    image: "/demo-photos/23.jpg",
    alt: "Friends standing together outdoors in warm golden-hour sun",
    legend: "(02) 12/07 Penang — Golden-hour walk before ferry departure",
    variant: "proofOffsetDown",
  },
  {
    id: "(03)",
    image: "/demo-photos/26.jpg",
    alt: "Warm glowing corner restaurant interior seen through glass at night",
    legend: "(03) 14/08 Singapore — Corner dining room in warm afternoon light",
    variant: "proofSquare",
  },
  {
    id: "(04)",
    image: "/demo-photos/28.jpg",
    alt: "Silhouetted group gathering under late summer dusk sky",
    legend: "(04) 23/08 Singapore — Silhouetted friends against golden ridge",
    variant: "proofWide",
  },
];

const TASTIES_ENTRIES: TastiesEntry[] = [
  {
    id: "(01)",
    image: "/demo-photos/01.jpg",
    alt: "Morning coffee cup and ceramic saucer in warm table light",
    meta: "(01) 08/01/26 · 08:24 · SINGAPORE",
    dish: "Morning coffee on ceramic saucer",
  },
  {
    id: "(02)",
    image: "/demo-photos/03.jpg",
    alt: "Fresh crusty sourdough loaves dusted with flour on dark baker counter",
    meta: "(02) 25/01/26 · 09:12 · SINGAPORE",
    dish: "Flour-dusted sourdough loaves",
  },
  {
    id: "(03)",
    image: "/demo-photos/05.jpg",
    alt: "Steaming bowl of broth noodles with chopsticks and soft egg",
    meta: "(03) 07/02/26 · 20:14 · PENANG",
    dish: "Steaming broth noodles & soft egg",
  },
  {
    id: "(04)",
    image: "/demo-photos/07.jpg",
    alt: "Pan-seared pleated dumplings plated on stoneware",
    meta: "(04) 09/02/26 · 19:02 · PENANG",
    dish: "Pan-seared pleated dumplings",
  },
  {
    id: "(05)",
    image: "/demo-photos/09.jpg",
    alt: "Fresh tangerine with stem and leaf against bright blue",
    meta: "(05) 18/03/26 · 10:05 · SINGAPORE",
    dish: "Fresh market tangerine in morning light",
  },
  {
    id: "(06)",
    image: "/demo-photos/13.jpg",
    alt: "Sliced sashimi and nigiri arranged on slate counter",
    meta: "(06) 12/04/26 · 20:05 · TOKYO",
    dish: "Sashimi and nigiri on slate counter",
  },
  {
    id: "(07)",
    image: "/demo-photos/17.jpg",
    alt: "Whisked green matcha tea in handmade ceramic bowl",
    meta: "(07) 05/05/26 · 14:30 · KYOTO",
    dish: "Whisked matcha in ceramic bowl",
  },
  {
    id: "(08)",
    image: "/demo-photos/21.jpg",
    alt: "Charred skewers and grill smoke at late-night counter",
    meta: "(08) 14/06/26 · 21:30 · TAIPEI",
    dish: "Charred late-night counter skewers",
  },
  {
    id: "(09)",
    image: "/demo-photos/27.jpg",
    alt: "Hot bowl of noodles with soft egg and greens on timber table",
    meta: "(09) 14/08/26 · 22:45 · SINGAPORE",
    dish: "Late-night noodle bowl with soft egg",
  },
];

function parseSlide(raw: string | string[] | undefined): SlideNumber {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "2") return 2;
  if (value === "3") return 3;
  return 1;
}

export default async function PopeyeLookbookPage({
  searchParams,
}: {
  searchParams: Promise<{ slide?: string | string[] }>;
}) {
  const resolved = await searchParams;
  const activeSlide = parseSlide(resolved.slide);

  return (
    <div className={styles.studioShell}>
      <header className={styles.topBar}>
        <div className={styles.topBarLeft}>
          <Link href="/lookbook" className={styles.backLink}>
            ← /lookbook
          </Link>
          <span className={styles.directionLabel}>
            Direction A · Tokyo Mook (Popeye &amp; Casa Brutus)
          </span>
        </div>

        <nav className={styles.tabBar} aria-label="Tokyo Mook spread slides">
          {SLIDE_TABS.map((tab) => {
            const isActive = tab.id === activeSlide;
            return (
              <Link
                key={tab.id}
                href={`/lookbook/popeye?slide=${tab.id}`}
                className={`${styles.tabItem} ${isActive ? styles.tabItemActive : ""}`}
                aria-current={isActive ? "page" : undefined}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className={styles.deskStage}>
        <div className={styles.bookWrapper}>
          <div className={styles.spread}>
            <div className={styles.spineGutter} aria-hidden="true" />

            {activeSlide === 1 && <SlideOne />}
            {activeSlide === 2 && <SlideTwo />}
            {activeSlide === 3 && <SlideThree />}
          </div>
        </div>
      </main>
    </div>
  );
}

function SlideOne() {
  return (
    <>
      <section
        className={`${styles.page} ${styles.coverPage}`}
        aria-label="Cover page"
      >
        <img
          src="/demo-photos/12.jpg"
          alt="Narrow rain-dampened Tokyo alley lined with glowing lantern signs"
          className={styles.coverPhoto}
        />
        <div className={styles.coverTopScrim} aria-hidden="true" />
        <div className={styles.coverBottomScrim} aria-hidden="true" />

        <div className={styles.coverOverlay}>
          <div className={styles.coverMastheadWrap}>
            <h1 className={styles.coverMasthead}>YEARZINE</h1>
            <div className={styles.coverSubMeta}>
              <span>TOKYO · KYOTO · PENANG · TAIPEI · SINGAPORE</span>
              <span>NO. 01</span>
            </div>
          </div>

          <div className={styles.coverFooter}>
            <span className={styles.coverYear}>2026</span>
            <div className={styles.coverStampBlock}>
              <span className={styles.coverStampMain}>
                ARCHIVE EDITION · 32 PLATES
              </span>
              <span className={styles.coverStampFolio}>P. 01 · COVER</span>
            </div>
          </div>
        </div>
      </section>

      <section
        className={`${styles.page} ${styles.contentsPage}`}
        aria-label="Contents page"
      >
        <div>
          <div className={styles.contentsHeader}>
            <h2 className={styles.contentsTitle}>CONTENTS</h2>
            <span className={styles.contentsMeta}>P. 02 · SIX CHAPTERS</span>
          </div>

          <div className={styles.contentsList}>
            {CONTENTS_CHAPTERS.map((row) => (
              <div key={row.folio} className={styles.contentsRow}>
                <span className={styles.contentsFolio}>{row.folio}</span>
                <div className={styles.contentsTextCol}>
                  <span className={styles.contentsChapterTitle}>
                    {row.title}
                  </span>
                  <span className={styles.contentsChapterDate}>{row.date}</span>
                </div>
                <div className={styles.contentsStripWrap}>
                  <img
                    src={row.image}
                    alt={row.alt}
                    className={styles.contentsStripImg}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.colophonBlock}>
          <div className={styles.colophonHeader}>
            <span>DIRECTION CONTRACT</span>
            <span>SPECIFICATION</span>
          </div>
          <div className={styles.colophonTable}>
            {DIRECTION_CONTRACT.map((item) => (
              <div key={item.label} className={styles.colophonRow}>
                <span className={styles.colophonKey}>{item.label}</span>
                <span className={styles.colophonValue}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function SlideTwo() {
  const leftFrames = SUMMER_FRAMES.slice(0, 2);
  const rightFrames = SUMMER_FRAMES.slice(2, 4);

  return (
    <>
      <section
        className={`${styles.page} ${styles.canaryPageLeft}`}
        aria-label="August opener left page"
      >
        <div className={styles.canaryTopBarLeft}>
          <span>CHAPTER 04 · SUMMER STOCK</span>
          <span>JUL–AUG 2026</span>
        </div>

        <div className={styles.canaryWordBandLeft}>
          <h1 className={styles.canaryMonthWord}>AUG</h1>
        </div>

        <div className={styles.canaryStripLeft}>
          {leftFrames.map((frame) => (
            <div
              key={frame.id}
              className={`${styles.proofCard} ${styles[frame.variant]}`}
            >
              <img
                src={frame.image}
                alt={frame.alt}
                className={styles.proofImg}
              />
              <span className={styles.proofCallout}>{frame.id}</span>
            </div>
          ))}
        </div>

        <div className={styles.canaryBottomLeft}>
          <p className={styles.canaryNote}>
            High-summer coastal crossings in Penang into late August night
            tables across Singapore.
          </p>
          <span className={styles.canaryFolio}>P. 12</span>
        </div>
      </section>

      <section
        className={`${styles.page} ${styles.canaryPageRight}`}
        aria-label="August opener right page"
      >
        <div className={styles.canaryTopBarRight}>
          <span>PENANG &amp; SINGAPORE</span>
          <span>FOUR PROOF FRAMES</span>
        </div>

        <div className={styles.canaryWordBandRight}>
          <span className={styles.canaryMonthWord} aria-hidden="true">
            UST
          </span>
        </div>

        <div className={styles.canaryStripRight}>
          {rightFrames.map((frame) => (
            <div
              key={frame.id}
              className={`${styles.proofCard} ${styles[frame.variant]}`}
            >
              <img
                src={frame.image}
                alt={frame.alt}
                className={styles.proofImg}
              />
              <span className={styles.proofCallout}>{frame.id}</span>
            </div>
          ))}
        </div>

        <div className={styles.museumLegendWrap}>
          <div className={styles.museumLegendHeader}>
            <span>PLATE LEGEND · (01)–(04)</span>
            <span>P. 13</span>
          </div>
          <ul className={styles.museumLegendList}>
            {SUMMER_FRAMES.map((frame) => (
              <li key={frame.id} className={styles.museumLegendItem}>
                {frame.legend}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function SlideThree() {
  const topTrio = TASTIES_ENTRIES.slice(0, 3);
  const gridSix = TASTIES_ENTRIES.slice(3, 9);
  const legendLeft = TASTIES_ENTRIES.slice(0, 5);
  const legendRight = TASTIES_ENTRIES.slice(5, 9);

  return (
    <>
      <section
        className={`${styles.page} ${styles.tastiesLeft}`}
        aria-label="Tasties culinary catalog left page"
      >
        <div className={styles.tastiesHeader}>
          <div className={styles.tastiesTitleRow}>
            <h1 className={styles.tastiesMasthead}>TASTIES</h1>
            <span className={styles.tastiesFolio}>P. 09</span>
          </div>
          <p className={styles.tastiesSubhead}>
            NINE MEALS WORTH KEEPING · JAN–NOV 2026
          </p>
        </div>

        <div className={styles.tastiesTopTrio}>
          {topTrio.map((entry) => (
            <div key={entry.id} className={styles.squarePlate}>
              <img
                src={entry.image}
                alt={entry.alt}
                className={styles.squarePlateImg}
              />
              <span className={styles.plateCornerTag}>{entry.id}</span>
            </div>
          ))}
        </div>

        <div className={styles.tastiesLegendGrid}>
          <div className={styles.tastiesLegendCol}>
            {legendLeft.map((entry) => (
              <div key={entry.id} className={styles.tastiesLegendRow}>
                <span className={styles.tastiesLegendMeta}>{entry.meta}</span>
                <span className={styles.tastiesLegendDish}>{entry.dish}</span>
              </div>
            ))}
          </div>
          <div className={styles.tastiesLegendCol}>
            {legendRight.map((entry) => (
              <div key={entry.id} className={styles.tastiesLegendRow}>
                <span className={styles.tastiesLegendMeta}>{entry.meta}</span>
                <span className={styles.tastiesLegendDish}>{entry.dish}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        className={`${styles.page} ${styles.tastiesRight}`}
        aria-label="Tasties culinary catalog right page"
      >
        <div className={styles.tastiesRightHeader}>
          <span>CULINARY INDEX · PLATES (04)–(09)</span>
          <span>P. 10</span>
        </div>

        <div className={styles.tastiesSixGridWrap}>
          <div className={styles.tastiesSixGrid}>
            {gridSix.map((entry) => (
              <div key={entry.id} className={styles.squarePlate}>
                <img
                  src={entry.image}
                  alt={entry.alt}
                  className={styles.squarePlateImg}
                />
                <span className={styles.plateCornerTag}>{entry.id}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.tastiesRightFooter}>
          <span>SINGAPORE · PENANG · TOKYO · KYOTO · TAIPEI</span>
          <span>ARCHIVE 2026</span>
        </div>
      </section>
    </>
  );
}
