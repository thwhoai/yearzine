import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import piexif from "piexifjs";
import exifr from "exifr";

const OUT_DIR = path.join(process.cwd(), "public", "demo-photos");

/**
 * 36 curated real camera-roll photographs for the Yearzine 2026 demo archive.
 * All photos come from Unsplash under the Unsplash License (zero AI-generated images).
 * Includes 32 keeper shots across 12 months + 4 realistic camera-roll cull shots
 * (1 burst duplicate, 1 motion-blurred pocket shot, 1 paper receipt, 1 dark underexposed frame).
 */
const PHOTO_SPECS = [
  // JAN - SINGAPORE (Morning / Quiet / Food)
  {
    file: "01.jpg",
    url: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:01:08 08:24:11",
    city: "Singapore",
    lat: 1.2834,
    lon: 103.8607,
    themes: ["food", "quiet_moments"],
    summary: "Morning coffee cup and ceramic saucer in warm table light",
    role: "supporting",
    credit: "Unsplash / Nathan Dumlao",
  },
  {
    file: "02.jpg",
    url: "https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1565967511849-76a60a516170?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:01:14 17:45:03",
    city: "Singapore",
    lat: 1.2801,
    lon: 103.8510,
    themes: ["architecture", "transit"],
    summary: "Singapore riverfront skyline at late afternoon blue hour",
    role: "hero",
    credit: "Unsplash / Hu Chen",
  },
  {
    file: "03.jpg",
    url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:01:25 09:12:40",
    city: "Singapore",
    lat: 1.3048,
    lon: 103.8318,
    themes: ["food"],
    summary: "Fresh crusty sourdough loaves dusted with flour on dark baker counter",
    role: "supporting",
    credit: "Unsplash / Mae Mu",
  },

  // FEB - GEORGE TOWN, PENANG (Heritage, Street Food, Transit)
  {
    file: "04.jpg",
    url: "https://images.unsplash.com/photo-1596422846543-75c6fc197f07?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:02:06 10:15:19",
    city: "Penang",
    lat: 5.4141,
    lon: 100.3288,
    themes: ["trips", "architecture"],
    summary: "Sunlit colonial shophouse facade and painted shutters",
    role: "hero",
    credit: "Unsplash / Penang Street",
  },
  {
    file: "05.jpg",
    url: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1557872943-16a5ac26437e?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:02:07 20:14:05",
    city: "Penang",
    lat: 5.4164,
    lon: 100.3327,
    themes: ["food"],
    summary: "Steaming bowl of broth noodles with chopsticks and soft egg",
    role: "hero",
    credit: "Unsplash / Diego Lozano",
  },
  // CULL 1: Burst duplicate taken 3 seconds after 05.jpg
  {
    file: "06.jpg",
    duplicateOf: "05.jpg",
    cropShift: true,
    capturedAt: "2026:02:07 20:14:08",
    city: "Penang",
    lat: 5.4164,
    lon: 100.3327,
    themes: ["food"],
    summary: "Near-duplicate burst shot of the noodle bowl 3 seconds later",
    role: "cut",
    cutReason: "burst_duplicate",
    credit: "Unsplash / Diego Lozano (burst variant)",
  },
  {
    file: "07.jpg",
    url: "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:02:09 19:02:33",
    city: "Penang",
    lat: 5.4180,
    lon: 100.3390,
    themes: ["food"],
    summary: "Pan-seared pleated dumplings plated on stoneware",
    role: "supporting",
    credit: "Unsplash / Charles Deluvio",
  },

  // MAR - SINGAPORE QUIET DOMESTIC & MARKETS
  {
    file: "08.jpg",
    url: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:03:04 15:22:18",
    city: "Singapore",
    lat: 1.3120,
    lon: 103.8832,
    themes: ["quiet_moments"],
    summary: "Afternoon window light across linen curtains and quiet timber chair",
    role: "hero",
    credit: "Unsplash / Collov Home Design",
  },
  {
    file: "09.jpg",
    url: "https://images.unsplash.com/photo-1557800636-894a64c1696f?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1582979512210-99b6a53386f9?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:03:18 10:05:44",
    city: "Singapore",
    lat: 1.2815,
    lon: 103.8442,
    themes: ["food"],
    summary: "Fresh tangerines and market citrus stacked in morning light",
    role: "supporting",
    credit: "Unsplash / Mae Mu",
  },
  // CULL 2: Receipt / paper slip flatlay
  {
    file: "10.jpg",
    url: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:03:22 14:11:02",
    city: "Singapore",
    lat: 1.2931,
    lon: 103.8520,
    themes: ["quiet_moments"],
    summary: "Printed paper bill and receipt notes on table",
    role: "cut",
    cutReason: "receipt_or_document",
    credit: "Unsplash / Kelly Sikkema",
  },

  // APR - TOKYO (Transit, Crosswalks, Izakaya, Architecture)
  {
    file: "11.jpg",
    url: "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:04:10 19:50:12",
    city: "Tokyo",
    lat: 35.6595,
    lon: 139.7004,
    themes: ["transit", "trips"],
    summary: "Evening city intersection with neon reflections and pedestrians",
    role: "cover_candidate",
    credit: "Unsplash / Louie Martinez",
  },
  {
    file: "12.jpg",
    url: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1536098561742-ca998e48cbcc?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:04:11 21:18:45",
    city: "Tokyo",
    lat: 35.6938,
    lon: 139.7034,
    themes: ["transit", "architecture"],
    summary: "Narrow rain-dampened alley lined with glowing lantern signs",
    role: "hero",
    credit: "Unsplash / Jezael Melgoza",
  },
  {
    file: "13.jpg",
    url: "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:04:12 20:05:30",
    city: "Tokyo",
    lat: 35.6655,
    lon: 139.7707,
    themes: ["food"],
    summary: "Sliced sashimi and nigiri arranged on slate counter",
    role: "supporting",
    credit: "Unsplash / Jakub Dziubak",
  },
  {
    file: "14.jpg",
    url: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:04:14 07:48:09",
    city: "Tokyo",
    lat: 35.6812,
    lon: 139.7671,
    themes: ["transit", "quiet_moments"],
    summary: "Early morning commuter platform and train lines in soft haze",
    role: "supporting",
    credit: "Unsplash / Susann Schuster",
  },

  // MAY - KYOTO (Duotone Candidate: Timber, Bamboo, Matcha, Quiet Streets)
  {
    file: "15.jpg",
    url: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:05:03 16:40:22",
    city: "Kyoto",
    lat: 35.0037,
    lon: 135.7785,
    themes: ["trips", "architecture"],
    summary: "Wooden machiya street at dusk with warm lanterns",
    role: "hero",
    credit: "Unsplash / Su San Lee",
  },
  {
    file: "16.jpg",
    url: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:05:04 08:15:51",
    city: "Kyoto",
    lat: 35.0168,
    lon: 135.6713,
    themes: ["nature", "quiet_moments"],
    summary: "Tall green bamboo stalks filtering morning light",
    role: "supporting",
    credit: "Unsplash / Sorasak",
  },
  {
    file: "17.jpg",
    url: "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:05:05 14:30:10",
    city: "Kyoto",
    lat: 35.0116,
    lon: 135.7681,
    themes: ["food", "quiet_moments"],
    summary: "Whisked green matcha tea in handmade ceramic bowl",
    role: "supporting",
    credit: "Unsplash / Matcha Co",
  },
  {
    file: "18.jpg",
    url: "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:05:06 11:08:29",
    city: "Kyoto",
    lat: 34.9671,
    lon: 135.7727,
    themes: ["architecture", "trips"],
    summary: "Vermilion shrine torii colonnade in quiet midday shadow",
    role: "supporting",
    credit: "Unsplash / David Edelstein",
  },

  // JUN - TAIPEI (Night Markets, Rain, Train Windows, Blur Cull)
  {
    file: "19.jpg",
    url: "https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:06:12 18:55:04",
    city: "Taipei",
    lat: 25.0330,
    lon: 121.5654,
    themes: ["trips", "transit"],
    summary: "Evening urban hillside lanterns overlooking distant city ridge",
    role: "hero",
    credit: "Unsplash / Vernon Raineil Cenzon",
  },
  // CULL 3: Motion-blurred accidental street frame
  {
    file: "20.jpg",
    url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1800&q=85",
    blurAmount: 18,
    capturedAt: "2026:06:13 22:08:17",
    city: "Taipei",
    lat: 25.0478,
    lon: 121.5170,
    themes: ["transit"],
    summary: "Motion-blurred pocket frame of evening street lights",
    role: "cut",
    cutReason: "motion_blur",
    credit: "Unsplash / Jason Leung (blurred sample)",
  },
  {
    file: "21.jpg",
    url: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:06:14 21:30:44",
    city: "Taipei",
    lat: 25.0558,
    lon: 121.5153,
    themes: ["food"],
    summary: "Charred skewers and grill smoke at late-night counter",
    role: "supporting",
    credit: "Unsplash / Victoria Shes",
  },

  // JUL - COASTAL SUMMER (Giant-Month Opener & People)
  {
    file: "22.jpg",
    url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:07:11 17:12:00",
    city: "Penang",
    lat: 5.4750,
    lon: 100.2460,
    themes: ["nature", "trips"],
    summary: "Wide pastel shoreline wave rolling onto bright sand at sunset",
    role: "hero",
    credit: "Unsplash / Sean Oulashin",
  },
  {
    file: "23.jpg",
    url: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:07:12 18:10:25",
    city: "Penang",
    lat: 5.4680,
    lon: 100.2510,
    themes: ["people", "trips"],
    summary: "Friends standing together outdoors in warm golden-hour sun",
    role: "supporting",
    credit: "Unsplash / Helena Lopes",
  },
  {
    file: "24.jpg",
    url: "https://images.unsplash.com/photo-1473116763249-2faaef81ccda?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1505118380757-91f5f5632de0?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:07:19 09:42:11",
    city: "Singapore",
    lat: 1.3008,
    lon: 103.9122,
    themes: ["nature", "quiet_moments"],
    summary: "Coastal horizon line and calm morning surf",
    role: "supporting",
    credit: "Unsplash / Derek Thomson",
  },
  {
    file: "25.jpg",
    url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:07:24 16:05:38",
    city: "Penang",
    lat: 5.4240,
    lon: 100.2680,
    themes: ["trips", "transit"],
    summary: "Open boat hull gliding across glassy coastal bay water",
    role: "supporting",
    credit: "Unsplash / Pietro De Grandi",
  },

  // AUG - LATE SUMMER NIGHTS & RAMEN / FRIENDS
  {
    file: "26.jpg",
    url: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:08:14 22:18:05",
    city: "Singapore",
    lat: 1.2980,
    lon: 103.8560,
    themes: ["food", "people"],
    summary: "Warm glowing corner restaurant interior seen through glass at night",
    role: "hero",
    credit: "Unsplash / Jay Wennington",
  },
  {
    file: "27.jpg",
    url: "https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:08:14 22:45:19",
    city: "Singapore",
    lat: 1.2981,
    lon: 103.8562,
    themes: ["food"],
    summary: "Hot wok-tossed noodles with herbs and chili oil on ceramic plate",
    role: "supporting",
    credit: "Unsplash / Mae Mu",
  },
  {
    file: "28.jpg",
    url: "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:08:23 19:28:40",
    city: "Singapore",
    lat: 1.2897,
    lon: 103.8465,
    themes: ["people"],
    summary: "Silhouetted group gathering under late summer dusk sky",
    role: "supporting",
    credit: "Unsplash / Chang Duong",
  },

  // SEP - TRANSIT & QUIET STUDY
  {
    file: "29.jpg",
    url: "https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:09:05 08:38:15",
    city: "Tokyo",
    lat: 35.6895,
    lon: 139.6917,
    themes: ["transit"],
    summary: "Moving train seen across steel tracks in crisp morning light",
    role: "supporting",
    credit: "Unsplash / Jack Anstey",
  },
  {
    file: "30.jpg",
    url: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:09:16 13:52:07",
    city: "Singapore",
    lat: 1.2792,
    lon: 103.8415,
    themes: ["food", "people"],
    summary: "Overhead wooden table with poured iced coffee and shared cups",
    role: "supporting",
    credit: "Unsplash / Nathan Dumlao",
  },
  // CULL 4: Dark underexposed pavement frame
  {
    file: "31.jpg",
    url: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=1800&q=85",
    darken: true,
    capturedAt: "2026:09:27 23:41:55",
    city: "Singapore",
    lat: 1.2845,
    lon: 103.8515,
    themes: ["architecture"],
    summary: "Severely underexposed dark pocket frame",
    role: "cut",
    cutReason: "underexposed",
    credit: "Unsplash / Sean Pollock (darkened sample)",
  },

  // OCT - FERRY CROSSING & COASTAL EVENING
  {
    file: "32.jpg",
    url: "https://images.unsplash.com/photo-1500375592092-40eb2168fd21?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:10:02 18:15:30",
    city: "Penang",
    lat: 5.4110,
    lon: 100.3440,
    themes: ["transit", "trips", "nature"],
    summary: "Deep blue ocean swell and white foam from deck rail at twilight",
    role: "hero",
    credit: "Unsplash / Matt Hardy",
  },
  {
    file: "33.jpg",
    url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:10:18 22:10:00",
    city: "Kyoto",
    lat: 35.0394,
    lon: 135.7292,
    themes: ["nature", "quiet_moments"],
    summary: "Blue alpine ridge beneath clear night stars",
    role: "supporting",
    credit: "Unsplash / Benjamin Voros",
  },

  // NOV - QUIET CLOSING FRAMES & WINTER LIGHT
  {
    file: "34.jpg",
    url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:11:08 16:28:14",
    city: "Taipei",
    lat: 25.1720,
    lon: 121.5290,
    themes: ["nature", "quiet_moments"],
    summary: "Wide still valley river reflecting pale late-afternoon sky",
    role: "hero",
    credit: "Unsplash / Bailey Zindel",
  },
  {
    file: "35.jpg",
    url: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:11:19 10:44:50",
    city: "Singapore",
    lat: 1.3095,
    lon: 103.8592,
    themes: ["quiet_moments", "architecture"],
    summary: "Framed paper prints leaning along warm plaster shelf in morning sun",
    role: "supporting",
    credit: "Unsplash / Sarah Dorweiler",
  },
  {
    file: "36.jpg",
    url: "https://images.unsplash.com/photo-1488459716781-31db52582fe9?auto=format&fit=crop&w=1800&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1557800636-894a64c1696f?auto=format&fit=crop&w=1800&q=85",
    capturedAt: "2026:11:28 11:20:05",
    city: "Singapore",
    lat: 1.2830,
    lon: 103.8440,
    themes: ["food"],
    summary: "Wooden crates of seasonal vegetables and produce at morning stall",
    role: "supporting",
    credit: "Unsplash / Jacopo Maia",
  },
];

function toDmsRational(degFloat) {
  const abs = Math.abs(degFloat);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.round((minFloat - min) * 60 * 100);
  return [
    [deg, 1],
    [min, 1],
    [sec, 100],
  ];
}

function embedExif(jpegBuffer, spec, width, height) {
  const exifObj = {
    "0th": {
      [piexif.ImageIFD.Make]: "Yearzine Demo Camera",
      [piexif.ImageIFD.Model]: "35mm Digital",
      [piexif.ImageIFD.Orientation]: 1,
      [piexif.ImageIFD.DateTime]: spec.capturedAt,
    },
    Exif: {
      [piexif.ExifIFD.DateTimeOriginal]: spec.capturedAt,
      [piexif.ExifIFD.DateTimeDigitized]: spec.capturedAt,
      [piexif.ExifIFD.PixelXDimension]: width,
      [piexif.ExifIFD.PixelYDimension]: height,
    },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: spec.lat >= 0 ? "N" : "S",
      [piexif.GPSIFD.GPSLatitude]: toDmsRational(spec.lat),
      [piexif.GPSIFD.GPSLongitudeRef]: spec.lon >= 0 ? "E" : "W",
      [piexif.GPSIFD.GPSLongitude]: toDmsRational(spec.lon),
    },
  };
  const exifBytes = piexif.dump(exifObj);
  const dataUri = "data:image/jpeg;base64," + jpegBuffer.toString("base64");
  const inserted = piexif.insert(exifBytes, dataUri);
  const base64 = inserted.split(",")[1];
  return Buffer.from(base64, "base64");
}

async function fetchImageBuffer(spec) {
  for (const candidate of [spec.url, spec.fallbackUrl].filter(Boolean)) {
    const res = await fetch(candidate, {
      headers: { "User-Agent": "YearzineDemoBuilder/1.0" },
    });
    if (res.ok) {
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.startsWith("image/")) {
        return { buffer: Buffer.from(await res.arrayBuffer()), sourceUrl: candidate };
      }
    }
  }
  throw new Error(`Failed to fetch photo for ${spec.file} (${spec.url})`);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const attribution = [];
  const manifest = {};

  for (const spec of PHOTO_SPECS) {
    const outPath = path.join(OUT_DIR, spec.file);
    let rawBuffer;
    let sourceUrl = "derived-burst";

    if (spec.duplicateOf) {
      rawBuffer = await fs.readFile(path.join(OUT_DIR, spec.duplicateOf));
      sourceUrl = `burst-of-${spec.duplicateOf}`;
    } else {
      const fetched = await fetchImageBuffer(spec);
      rawBuffer = fetched.buffer;
      sourceUrl = fetched.sourceUrl;
    }

    let pipeline = sharp(rawBuffer).rotate();
    const meta = await pipeline.metadata();

    if (spec.cropShift && meta.width && meta.height) {
      // Shift crop by ~2.5% to simulate a handheld burst frame 3 seconds later.
      const left = Math.max(1, Math.round(meta.width * 0.025));
      const top = Math.max(1, Math.round(meta.height * 0.02));
      pipeline = pipeline.extract({
        left,
        top,
        width: meta.width - left * 2,
        height: meta.height - top * 2,
      });
    }

    pipeline = pipeline.resize({
      width: 1800,
      height: 1800,
      fit: "inside",
      withoutEnlargement: true,
    });

    if (spec.blurAmount) {
      pipeline = pipeline.blur(spec.blurAmount);
    }
    if (spec.darken) {
      pipeline = pipeline.modulate({ brightness: 0.22, saturation: 0.65 });
    }

    const { data: processedJpeg, info } = await pipeline
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });

    const withExif = embedExif(processedJpeg, spec, info.width, info.height);
    await fs.writeFile(outPath, withExif);

    // Verify exifr reads back capturedAt and GPS cleanly.
    const parsed = await exifr.parse(withExif, { gps: true });
    if (!parsed?.DateTimeOriginal || typeof parsed?.latitude !== "number") {
      throw new Error(`EXIF verification failed for ${spec.file}`);
    }

    attribution.push({
      file: spec.file,
      sourceUrl,
      credit: spec.credit,
      license: "Unsplash License",
    });

    manifest[spec.file] = {
      city: spec.city,
      themes: spec.themes,
      summary: spec.summary,
      role: spec.role,
      cutReason: spec.cutReason ?? null,
    };

    console.log(
      `[demo] ${spec.file} (${info.width}x${info.height}, ${(withExif.length / 1024).toFixed(0)} KB) -> ${spec.city} ${spec.capturedAt}`,
    );
  }

  await fs.writeFile(
    path.join(OUT_DIR, "attribution.json"),
    JSON.stringify(attribution, null, 2),
  );
  await fs.writeFile(
    path.join(OUT_DIR, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  console.log(`\nBuilt ${PHOTO_SPECS.length} demo photos with verified EXIF in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
