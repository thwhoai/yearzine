import { Newsreader } from "next/font/google";
import Link from "next/link";
import styles from "./apartamento.module.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal"],
  variable: "--font-newsreader",
  display: "swap",
});

type SlideId = "1" | "2" | "3";

interface ContentsEntry {
  chapter: string;
  date: string;
  title: string;
  city: string;
  photo: string;
  alt: string;
  folio: string;
}

const CONTENTS_ENTRIES: ContentsEntry[] = [
  {
    chapter: "CH. 01",
    date: "14 FEB 26",
    title: "Morning Cups & Linen Shade",
    city: "SINGAPORE",
    photo: "/demo-photos/01.jpg",
    alt: "Morning coffee cup on ceramic saucer in warm light",
    folio: "04",
  },
  {
    chapter: "CH. 02",
    date: "03 MAY 26",
    title: "Bamboo Light Before Eight",
    city: "KYOTO",
    photo: "/demo-photos/16.jpg",
    alt: "Tall green bamboo stalks filtering morning light",
    folio: "18",
  },
  {
    chapter: "CH. 03",
    date: "19 JUN 26",
    title: "Ferry Swell Off George Town",
    city: "PENANG",
    photo: "/demo-photos/22.jpg",
    alt: "Pastel shoreline wave rolling onto bright sand at dusk",
    folio: "34",
  },
  {
    chapter: "CH. 04",
    date: "27 JUL 26",
    title: "Lantern Alley, Shinbashi",
    city: "TOKYO",
    photo: "/demo-photos/12.jpg",
    alt: "Narrow rain-dampened alley lined with glowing lantern signs",
    folio: "46",
  },
  {
    chapter: "CH. 05",
    date: "14 AUG 26",
    title: "After Rain on Club Street",
    city: "SINGAPORE",
    photo: "/demo-photos/26.jpg",
    alt: "Warm glowing corner restaurant interior seen through glass",
    folio: "60",
  },
  {
    chapter: "CH. 06",
    date: "08 NOV 26",
    title: "Valley Water at Dusk",
    city: "TAIPEI",
    photo: "/demo-photos/34.jpg",
    alt: "Wide still valley river reflecting pale late-afternoon sky",
    folio: "80",
  },
];

const TABS: { id: SlideId; label: string }[] = [
  { id: "1", label: "1. Monograph Cover" },
  { id: "2", label: "2. Cross-Spine 70/30 Memory" },
  { id: "3", label: "3. Quiet Breathing Spread" },
];

function resolveSlide(raw: string | string[] | undefined): SlideId {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === "2" || val === "3") return val;
  return "1";
}

export default async function ApartamentoLookbookPage({
  searchParams,
}: {
  searchParams: Promise<{ slide?: string | string[] }>;
}) {
  const params = await searchParams;
  const activeSlide = resolveSlide(params.slide);

  return (
    <div className={`${styles.shell} ${newsreader.variable}`}>
      <header className={styles.topBar}>
        <div className={styles.topLeft}>
          <Link href="/lookbook" className={styles.backLink}>
            ← Lookbook
          </Link>
          <span className={styles.topDivider} aria-hidden="true" />
          <span className={styles.directionLabel}>
            Direction B · Intimate Monograph
          </span>
        </div>

        <nav className={styles.tabBar} aria-label="Monograph spreads">
          {TABS.map((tab) => {
            const isActive = tab.id === activeSlide;
            return (
              <Link
                key={tab.id}
                href={`/lookbook/apartamento?slide=${tab.id}`}
                className={`${styles.tabLink} ${
                  isActive ? styles.tabLinkActive : ""
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className={styles.desk}>
        <article
          className={styles.bookSpread}
          aria-label="Intimate Monograph Open Book Spread"
        >
          {activeSlide === "1" && <MonographCoverSpread />}
          {activeSlide === "2" && <CrossSpineMemorySpread />}
          {activeSlide === "3" && <QuietBreathingSpread />}

          {/* Realistic center binding shadow & crease */}
          <div className={styles.spineShadow} aria-hidden="true" />

          {/* Subtle SVG paper-fiber micro-grain at 3% opacity */}
          <svg
            className={styles.paperGrain}
            aria-hidden="true"
            width="100%"
            height="100%"
          >
            <filter id="apartamento-paper-grain">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves="3"
                stitchTiles="stitch"
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect
              width="100%"
              height="100%"
              filter="url(#apartamento-paper-grain)"
            />
          </svg>
        </article>
      </main>
    </div>
  );
}

function MonographCoverSpread() {
  return (
    <>
      <section className={`${styles.page} ${styles.coverPage}`}>
        <div className={styles.coverHeader}>
          <p className={`${styles.mono} ${styles.coverKicker}`}>
            ANNUAL MONOGRAPH · EDITION I
          </p>
          <h1 className={`${styles.serif} ${styles.coverTitle}`}>
            Yearzine, Twenty Twenty-Six
          </h1>
        </div>

        <div className={styles.coverPhotoWrap}>
          <div className={styles.coverPhotoFrame}>
            <img
              src="/demo-photos/32.jpg"
              alt="Deep blue ocean swell and white foam from ferry deck rail at twilight"
              className={styles.coverPhoto}
            />
          </div>
          <p className={`${styles.mono} ${styles.coverPlateCaption}`}>
            <span>PLATE 01 · PENANG FERRY RAIL</span>
            <span>18:15</span>
          </p>
        </div>

        <footer className={styles.coverFooter}>
          <p className={`${styles.mono} ${styles.coverCities}`}>
            SINGAPORE · PENANG · TOKYO · KYOTO · TAIPEI
          </p>
          <span className={`${styles.mono} ${styles.folio}`}>p. 01</span>
        </footer>
      </section>

      <section className={`${styles.page} ${styles.contentsPage}`}>
        <div className={styles.contentsHeader}>
          <h2 className={`${styles.mono} ${styles.contentsHeading}`}>CONTENTS</h2>
          <p className={`${styles.mono} ${styles.contentsSubhead}`}>
            SIX CHAPTERS · UNCOATED EDITION
          </p>
        </div>

        <div className={styles.contentsTable} role="list">
          {CONTENTS_ENTRIES.map((entry) => (
            <div
              key={entry.chapter}
              className={styles.contentsRow}
              role="listitem"
            >
              <div className={`${styles.mono} ${styles.contentsDate}`}>
                <div>{entry.chapter}</div>
                <div>{entry.date}</div>
              </div>

              <div className={styles.contentsTitleBlock}>
                <h3 className={`${styles.serif} ${styles.contentsTitle}`}>
                  {entry.title}
                </h3>
                <span className={`${styles.mono} ${styles.contentsPlace}`}>
                  {entry.city}
                </span>
              </div>

              <div className={styles.contentsStripWrap}>
                <img
                  src={entry.photo}
                  alt={entry.alt}
                  className={styles.contentsStrip}
                />
              </div>

              <span className={`${styles.mono} ${styles.contentsPageNum}`}>
                {entry.folio}
              </span>
            </div>
          ))}
        </div>

        <footer className={styles.contentsColophon}>
          <p className={`${styles.serif} ${styles.colophonText}`}>
            Collected from thirty-six camera-roll exposures across five cities,
            sequenced for quiet paper pacing.
          </p>
          <span className={`${styles.mono} ${styles.folio}`}>p. 02</span>
        </footer>
      </section>
    </>
  );
}

function CrossSpineMemorySpread() {
  return (
    <section className={styles.crossSpineSpread}>
      {/* Full-bleed across 100% Left Page + 22% across spine onto Right Page */}
      <div className={styles.bleedPhotoLayer}>
        <img
          src="/demo-photos/26.jpg"
          alt="Warm glowing corner restaurant interior seen through glass at night"
          className={styles.bleedPhoto}
        />
        <span className={`${styles.mono} ${styles.bleedFolioBadge}`}>p. 60</span>
      </div>

      {/* Remaining 78% of Right Page (#FAF8F3) */}
      <div className={styles.memoryRightColumn}>
        <span
          className={`${styles.mono} ${styles.outerEdgeFolio}`}
          aria-label="Chapter 05, Late August"
        >
          CHAPTER 05 · LATE AUGUST
        </span>

        <div className={styles.memoryHeader}>
          <h1 className={`${styles.serif} ${styles.memoryHeadline}`}>
            Corner Table
            <br />
            After Rain · 14/08/26
          </h1>
          <div className={`${styles.mono} ${styles.memoryVibeRule}`}>
            UNHURRIED / NIGHT STEAM / SINGAPORE
          </div>
        </div>

        <div className={styles.memoryInsetBlock}>
          <div className={styles.memoryInsetFrame}>
            <img
              src="/demo-photos/27.jpg"
              alt="Hot wok-tossed noodles with herbs and chili oil on ceramic plate"
              className={styles.memoryInsetPhoto}
            />
          </div>
          <p className={`${styles.mono} ${styles.memoryInsetCaption}`}>
            FIG. 02 · CHILI OIL NOODLES, 22:45
          </p>
        </div>

        <p className={`${styles.serif} ${styles.memoryNote}`}>
          Twenty minutes after the August downpour cleared, the corner room
          still held the warmth of hanging lamps and timber tables. We stayed
          past ten for one last bowl of hand-pulled chili oil noodles while the
          asphalt outside cooled.
        </p>

        <footer className={styles.memoryFooter}>
          <span className={styles.mono}>CLUB STREET · 1.28°N</span>
          <span className={styles.mono}>p. 61</span>
        </footer>
      </div>
    </section>
  );
}

function QuietBreathingSpread() {
  return (
    <>
      <section className={`${styles.page} ${styles.quietLeftPage}`}>
        <div className={`${styles.mono} ${styles.quietTopStub}`}>
          <span>CHAPTER 06 · AUTUMN RETURN</span>
          <span>PLATE XI</span>
        </div>

        <figure className={styles.quietHeroCluster}>
          <div className={styles.quietHeroFrame}>
            <img
              src="/demo-photos/34.jpg"
              alt="Wide still valley river reflecting pale late-afternoon sky in Taipei"
              className={styles.quietHeroPhoto}
            />
          </div>
          <figcaption className={`${styles.mono} ${styles.quietHeroCaption}`}>
            08/11/26 · 16:28 · TAIPEI
          </figcaption>
        </figure>

        <div className={`${styles.mono} ${styles.quietTopStub}`}>
          <span>p. 80</span>
          <span>VALLEY WATER AT DUSK</span>
        </div>
      </section>

      <section className={`${styles.page} ${styles.quietRightPage}`}>
        <div className={`${styles.mono} ${styles.quietRightHeader}`}>
          <span>STILL HOURS · ARCHIVE INDEX</span>
        </div>

        <div className={styles.quietBottomGroup}>
          <div className={styles.stampRow}>
            <div className={styles.stampFrame}>
              <img
                src="/demo-photos/08.jpg"
                alt="Afternoon window light across linen curtains and quiet timber chair"
                className={styles.stampPhoto}
              />
            </div>
            <div className={styles.stampFrame}>
              <img
                src="/demo-photos/24.jpg"
                alt="Coastal horizon line and calm morning surf"
                className={styles.stampPhoto}
              />
            </div>
            <div className={styles.stampFrame}>
              <img
                src="/demo-photos/35.jpg"
                alt="Framed paper prints leaning along warm plaster shelf in morning sun"
                className={styles.stampPhoto}
              />
            </div>
          </div>

          <div className={styles.stampCaptionBar}>
            <p className={`${styles.mono} ${styles.stampCaptionText}`}>
              LINEN CURTAINS · MORNING SURF · PLASTER SHELF — SINGAPORE
            </p>
            <span className={`${styles.mono} ${styles.folio}`}>p. 81</span>
          </div>
        </div>
      </section>
    </>
  );
}
