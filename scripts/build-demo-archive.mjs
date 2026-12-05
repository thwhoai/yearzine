import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import piexif from "piexifjs";
import exifr from "exifr";

const OUT_DIR = path.join(process.cwd(), "public", "demo-photos");
const CONCURRENCY = 8;

/**
 * 100 curated real camera-roll photographs for the Yearzine 2026 demo archive.
 * Zero AI-generated images: every image comes from Unsplash (Unsplash License)
 * or Openverse/Flickr/Wikimedia (CC0 / CC BY / CC BY-SA).
 *
 * Composition:
 * - 88 distinct keeper shots across Jan-Dec 2026 (Singapore, Penang, Tokyo, Kyoto, Taipei)
 * - 12 realistic camera-roll culls:
 *   - 4 burst_duplicate
 *   - 4 receipt_or_document (including 3 tall mobile screenshot dimensions 640x1386)
 *   - 2 motion_blur
 *   - 2 underexposed
 * - ~70% Apple iPhone 16 Pro EXIF (for realistic Portra 400 + camera metadata)
 */
const PHOTO_SPECS = [
  // =========================================================================
  // 01..36 — Core 2026 timeline (preserved file IDs for lookbook compatibility)
  // =========================================================================

  // JAN - SINGAPORE
  {
    file: "01.jpg",
    url: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:01:08 08:24:11",
    city: "Singapore",
    lat: 1.2834,
    lon: 103.8607,
    themes: ["food", "quiet_moments"],
    summary: "Morning coffee cup and ceramic saucer in warm table light",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Nathan Dumlao",
  },
  {
    file: "02.jpg",
    url: "https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1565967511849-76a60a516170?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:01:14 17:45:03",
    city: "Singapore",
    lat: 1.2801,
    lon: 103.8510,
    themes: ["architecture", "transit"],
    summary: "Singapore riverfront skyline at late afternoon blue hour",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / Hu Chen",
  },
  {
    file: "03.jpg",
    url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:01:25 09:12:40",
    city: "Singapore",
    lat: 1.3048,
    lon: 103.8318,
    themes: ["food"],
    summary: "Fresh crusty sourdough loaves dusted with flour on dark baker counter",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Mae Mu",
  },

  // FEB - PENANG
  {
    file: "04.jpg",
    url: "https://images.unsplash.com/photo-1596422846543-75c6fc197f07?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1583417319070-4a69db38a482?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:02:06 10:15:19",
    city: "Penang",
    lat: 5.4141,
    lon: 100.3288,
    themes: ["trips", "architecture"],
    summary: "Sunlit colonial shophouse facade and painted shutters",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Penang Street",
  },
  {
    file: "05.jpg",
    url: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1557872943-16a5ac26437e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:02:07 20:14:05",
    city: "Penang",
    lat: 5.4164,
    lon: 100.3327,
    themes: ["food"],
    summary: "Steaming bowl of broth noodles with chopsticks and soft egg",
    role: "hero",
    camera: "iphone",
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
    camera: "iphone",
    credit: "Unsplash / Diego Lozano (burst variant)",
  },
  {
    file: "07.jpg",
    url: "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:02:09 19:02:33",
    city: "Penang",
    lat: 5.4180,
    lon: 100.3390,
    themes: ["food"],
    summary: "Pan-seared pleated dumplings plated on stoneware",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Charles Deluvio",
  },

  // MAR - SINGAPORE
  {
    file: "08.jpg",
    url: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:03:04 15:22:18",
    city: "Singapore",
    lat: 1.3120,
    lon: 103.8832,
    themes: ["quiet_moments"],
    summary: "Afternoon window light across linen curtains and quiet timber chair",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / Collov Home Design",
  },
  {
    file: "09.jpg",
    url: "https://images.unsplash.com/photo-1557800636-894a64c1696f?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1582979512210-99b6a53386f9?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:03:18 10:05:44",
    city: "Singapore",
    lat: 1.2815,
    lon: 103.8442,
    themes: ["food"],
    summary: "Fresh tangerines and market citrus stacked in morning light",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Mae Mu",
  },
  // CULL 2: Receipt / paper slip flatlay
  {
    file: "10.jpg",
    url: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:03:22 14:11:02",
    city: "Singapore",
    lat: 1.2931,
    lon: 103.8520,
    themes: ["quiet_moments"],
    summary: "Printed paper bill and receipt notes on table",
    role: "cut",
    cutReason: "receipt_or_document",
    camera: "iphone",
    credit: "Unsplash / Kelly Sikkema",
  },

  // APR - TOKYO
  {
    file: "11.jpg",
    url: "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:10 19:50:12",
    city: "Tokyo",
    lat: 35.6595,
    lon: 139.7004,
    themes: ["transit", "trips"],
    summary: "Evening city intersection with neon reflections and pedestrians",
    role: "cover_candidate",
    camera: "iphone",
    credit: "Unsplash / Louie Martinez",
  },
  {
    file: "12.jpg",
    url: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1536098561742-ca998e48cbcc?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:11 21:18:45",
    city: "Tokyo",
    lat: 35.6938,
    lon: 139.7034,
    themes: ["transit", "architecture"],
    summary: "Narrow rain-dampened alley lined with glowing lantern signs",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / Jezael Melgoza",
  },
  {
    file: "13.jpg",
    url: "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:12 20:05:30",
    city: "Tokyo",
    lat: 35.6655,
    lon: 139.7707,
    themes: ["food"],
    summary: "Sliced sashimi and nigiri arranged on slate counter",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Jakub Dziubak",
  },
  {
    file: "14.jpg",
    url: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:14 07:48:09",
    city: "Tokyo",
    lat: 35.6812,
    lon: 139.7671,
    themes: ["transit", "quiet_moments"],
    summary: "Early morning commuter platform and train lines in soft haze",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Susann Schuster",
  },

  // MAY - KYOTO
  {
    file: "15.jpg",
    url: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:03 16:40:22",
    city: "Kyoto",
    lat: 35.0037,
    lon: 135.7785,
    themes: ["trips", "architecture"],
    summary: "Wooden machiya street at dusk with warm lanterns",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / Su San Lee",
  },
  {
    file: "16.jpg",
    url: "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:04 08:15:51",
    city: "Kyoto",
    lat: 35.0168,
    lon: 135.6713,
    themes: ["nature", "quiet_moments"],
    summary: "Tall green bamboo stalks filtering morning light",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Sorasak",
  },
  {
    file: "17.jpg",
    url: "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:05 14:30:10",
    city: "Kyoto",
    lat: 35.0116,
    lon: 135.7681,
    themes: ["food", "quiet_moments"],
    summary: "Whisked green matcha tea in handmade ceramic bowl",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Matcha Co",
  },
  {
    file: "18.jpg",
    url: "https://images.unsplash.com/photo-1528164344705-47542687000d?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:06 11:08:29",
    city: "Kyoto",
    lat: 34.9671,
    lon: 135.7727,
    themes: ["architecture", "trips"],
    summary: "Vermilion shrine torii colonnade in quiet midday shadow",
    role: "supporting",
    camera: "ricoh",
    credit: "Unsplash / David Edelstein",
  },

  // JUN - TAIPEI
  {
    file: "19.jpg",
    url: "https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:06:12 18:55:04",
    city: "Taipei",
    lat: 25.0330,
    lon: 121.5654,
    themes: ["trips", "transit"],
    summary: "Evening urban hillside lanterns overlooking distant city ridge",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Vernon Raineil Cenzon",
  },
  // CULL 3: Motion-blurred accidental street frame
  {
    file: "20.jpg",
    url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1400&q=85",
    blurAmount: 18,
    capturedAt: "2026:06:13 22:08:17",
    city: "Taipei",
    lat: 25.0478,
    lon: 121.5170,
    themes: ["transit"],
    summary: "Motion-blurred pocket frame of evening street lights",
    role: "cut",
    cutReason: "motion_blur",
    camera: "iphone",
    credit: "Unsplash / Jason Leung (blurred sample)",
  },
  {
    file: "21.jpg",
    url: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:06:14 21:30:44",
    city: "Taipei",
    lat: 25.0558,
    lon: 121.5153,
    themes: ["food"],
    summary: "Charred skewers and grill smoke at late-night counter",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Victoria Shes",
  },

  // JUL - COASTAL PENANG & SINGAPORE
  {
    file: "22.jpg",
    url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:07:11 17:12:00",
    city: "Penang",
    lat: 5.4750,
    lon: 100.2460,
    themes: ["nature", "trips"],
    summary: "Wide pastel shoreline wave rolling onto bright sand at sunset",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Sean Oulashin",
  },
  {
    file: "23.jpg",
    url: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:07:12 18:10:25",
    city: "Penang",
    lat: 5.4680,
    lon: 100.2510,
    themes: ["people", "trips"],
    summary: "Friends standing together outdoors in warm golden-hour sun",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Helena Lopes",
  },
  {
    file: "24.jpg",
    url: "https://images.unsplash.com/photo-1473116763249-2faaef81ccda?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1505118380757-91f5f5632de0?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:07:19 09:42:11",
    city: "Singapore",
    lat: 1.3008,
    lon: 103.9122,
    themes: ["nature", "quiet_moments"],
    summary: "Coastal horizon line and calm morning surf",
    role: "supporting",
    camera: "fuji",
    credit: "Unsplash / Derek Thomson",
  },
  {
    file: "25.jpg",
    url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:07:24 16:05:38",
    city: "Penang",
    lat: 5.4240,
    lon: 100.2680,
    themes: ["trips", "transit"],
    summary: "Open boat hull gliding across glassy coastal bay water",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Pietro De Grandi",
  },

  // AUG - SINGAPORE NIGHTS
  {
    file: "26.jpg",
    url: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:08:14 22:18:05",
    city: "Singapore",
    lat: 1.2980,
    lon: 103.8560,
    themes: ["food", "people"],
    summary: "Warm glowing corner restaurant interior seen through glass at night",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Jay Wennington",
  },
  {
    file: "27.jpg",
    url: "https://images.unsplash.com/photo-1552611052-33e04de081de?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:08:14 22:45:19",
    city: "Singapore",
    lat: 1.2981,
    lon: 103.8562,
    themes: ["food"],
    summary: "Hot wok-tossed noodles with herbs and chili oil on ceramic plate",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Mae Mu",
  },
  {
    file: "28.jpg",
    url: "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:08:23 19:28:40",
    city: "Singapore",
    lat: 1.2897,
    lon: 103.8465,
    themes: ["people"],
    summary: "Silhouetted group gathering under late summer dusk sky",
    role: "supporting",
    camera: "ricoh",
    credit: "Unsplash / Chang Duong",
  },

  // SEP - TOKYO & SINGAPORE
  {
    file: "29.jpg",
    url: "https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:09:05 08:38:15",
    city: "Tokyo",
    lat: 35.6895,
    lon: 139.6917,
    themes: ["transit"],
    summary: "Moving train seen across steel tracks in crisp morning light",
    role: "supporting",
    camera: "fuji",
    credit: "Unsplash / Jack Anstey",
  },
  {
    file: "30.jpg",
    url: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:09:16 13:52:07",
    city: "Singapore",
    lat: 1.2792,
    lon: 103.8415,
    themes: ["food", "people"],
    summary: "Overhead wooden table with poured iced coffee and shared cups",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Nathan Dumlao",
  },
  // CULL 4: Dark underexposed pocket frame
  {
    file: "31.jpg",
    url: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1508804185872-d7badad00f7d?auto=format&fit=crop&w=1400&q=85",
    darken: true,
    capturedAt: "2026:09:27 23:41:55",
    city: "Singapore",
    lat: 1.2845,
    lon: 103.8515,
    themes: ["architecture"],
    summary: "Severely underexposed dark pocket frame",
    role: "cut",
    cutReason: "underexposed",
    camera: "iphone",
    credit: "Unsplash / Sean Pollock (darkened sample)",
  },

  // OCT - PENANG & KYOTO
  {
    file: "32.jpg",
    url: "https://images.unsplash.com/photo-1500375592092-40eb2168fd21?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:10:02 18:15:30",
    city: "Penang",
    lat: 5.4110,
    lon: 100.3440,
    themes: ["transit", "trips", "nature"],
    summary: "Deep blue ocean swell and white foam from deck rail at twilight",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Matt Hardy",
  },
  {
    file: "33.jpg",
    url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:10:18 22:10:00",
    city: "Kyoto",
    lat: 35.0394,
    lon: 135.7292,
    themes: ["nature", "quiet_moments"],
    summary: "Blue alpine ridge beneath clear night stars",
    role: "supporting",
    camera: "fuji",
    credit: "Unsplash / Benjamin Voros",
  },

  // NOV - TAIPEI & SINGAPORE
  {
    file: "34.jpg",
    url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:11:08 16:28:14",
    city: "Taipei",
    lat: 25.1720,
    lon: 121.5290,
    themes: ["nature", "quiet_moments"],
    summary: "Wide still valley river reflecting pale late-afternoon sky",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Bailey Zindel",
  },
  {
    file: "35.jpg",
    url: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:11:19 10:44:50",
    city: "Singapore",
    lat: 1.3095,
    lon: 103.8592,
    themes: ["quiet_moments", "architecture"],
    summary: "Framed paper prints leaning along warm plaster shelf in morning sun",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Sarah Dorweiler",
  },
  {
    file: "36.jpg",
    url: "https://images.unsplash.com/photo-1488459716781-31db52582fe9?auto=format&fit=crop&w=1400&q=85",
    fallbackUrl: "https://images.unsplash.com/photo-1557800636-894a64c1696f?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:11:28 11:20:05",
    city: "Singapore",
    lat: 1.2830,
    lon: 103.8440,
    themes: ["food"],
    summary: "Wooden crates of seasonal vegetables and produce at morning stall",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Jacopo Maia",
  },

  // =========================================================================
  // 37..100 — Expanded 2026 Archive across Jan-Dec (64 additional frames)
  // =========================================================================

  // JAN - SINGAPORE (5 more: 4 keepers + 1 tall mobile screenshot cull)
  {
    file: "37.jpg",
    url: "https://images.unsplash.com/photo-1565967511849-76a60a516170?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:01:03 18:10:22",
    city: "Singapore",
    lat: 1.2838,
    lon: 103.8591,
    themes: ["architecture", "trips"],
    summary: "Glass conservatory domes glowing over Marina Bay waterfront at dusk",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Coleen Rivas",
  },
  {
    file: "38.jpg",
    url: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:01:11 08:52:14",
    city: "Singapore",
    lat: 1.2849,
    lon: 103.8336,
    themes: ["food", "quiet_moments"],
    summary: "Flaky golden croissants cooling on wire bakery rack in morning sun",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Kavita Joshi",
  },
  {
    file: "39.jpg",
    url: "https://live.staticflickr.com/7238/7395229892_a8a18a0e33_b.jpg",
    capturedAt: "2026:01:19 12:34:08",
    city: "Singapore",
    lat: 1.2852,
    lon: 103.8325,
    themes: ["food", "people"],
    summary: "Midday hawker centre stalls and bustling lunch tables under high ceiling",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / shankar s.",
  },
  {
    file: "40.jpg",
    url: "https://live.staticflickr.com/3177/3004650575_fcbf094965_b.jpg",
    capturedAt: "2026:01:29 16:48:19",
    city: "Singapore",
    lat: 1.3012,
    lon: 103.8590,
    themes: ["quiet_moments"],
    summary: "Neighborhood Kucinta cat resting along tiled shophouse step",
    role: "supporting",
    camera: "fuji",
    license: "CC BY-SA 2.0",
    credit: "Flickr / williamcho",
  },
  // CULL 5: Tall mobile screenshot (640x1386, aspectRatio 0.462 < 0.52)
  {
    file: "41.jpg",
    url: "https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1400&q=85",
    screenshotCrop: true,
    capturedAt: "2026:01:30 14:22:05",
    city: "Singapore",
    lat: 1.2903,
    lon: 103.8519,
    themes: ["quiet_moments"],
    summary: "Tall mobile screen capture of booking confirmation document",
    role: "cut",
    cutReason: "receipt_or_document",
    camera: "none",
    credit: "Unsplash / Scott Graham (screenshot crop)",
  },

  // FEB - PENANG (5 more keepers)
  {
    file: "42.jpg",
    url: "https://live.staticflickr.com/3941/15538831438_54d1ac1cc7_b.jpg",
    capturedAt: "2026:02:04 09:15:30",
    city: "Penang",
    lat: 5.4145,
    lon: 100.3375,
    themes: ["architecture", "trips"],
    summary: "Pastel George Town corner shophouses under crisp morning sky",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Phalinn Ooi",
  },
  {
    file: "43.jpg",
    url: "https://live.staticflickr.com/3943/15726876542_8ed934a291_b.jpg",
    capturedAt: "2026:02:05 15:40:12",
    city: "Penang",
    lat: 5.4149,
    lon: 100.3379,
    themes: ["people", "trips"],
    summary: "Strolling along Armenian Street past painted heritage walls",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Phalinn Ooi",
  },
  {
    file: "44.jpg",
    url: "https://live.staticflickr.com/3946/15530033639_64c96207e9_b.jpg",
    capturedAt: "2026:02:08 11:20:45",
    city: "Penang",
    lat: 5.4216,
    lon: 100.3346,
    themes: ["architecture", "trips"],
    summary: "Indigo-blue courtyard facade of Cheong Fatt Tze mansion",
    role: "hero",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / Phalinn Ooi",
  },
  {
    file: "45.jpg",
    url: "https://live.staticflickr.com/3059/2945449315_e897db2af0_b.jpg",
    capturedAt: "2026:02:11 16:05:18",
    city: "Penang",
    lat: 5.4172,
    lon: 100.3358,
    themes: ["architecture", "quiet_moments"],
    summary: "Narrow vertical lane with weathered plaster and shuttered balconies",
    role: "cover_candidate",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / Sheba Also",
  },
  {
    file: "46.jpg",
    url: "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:02:14 19:45:00",
    city: "Penang",
    lat: 5.4160,
    lon: 100.3320,
    themes: ["food"],
    summary: "Bamboo steamer basket filled with delicate pleated dumplings",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Charles Deluvio",
  },

  // MAR - SINGAPORE (5 more keepers)
  {
    file: "47.jpg",
    url: "https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:03:02 09:30:11",
    city: "Singapore",
    lat: 1.3105,
    lon: 103.8810,
    themes: ["quiet_moments"],
    summary: "Soft morning light falling across quiet wooden living room",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Spacejoy",
  },
  {
    file: "48.jpg",
    url: "https://live.staticflickr.com/5291/5545890683_c0f5c286d9_b.jpg",
    capturedAt: "2026:03:09 17:15:40",
    city: "Singapore",
    lat: 1.2869,
    lon: 103.8527,
    themes: ["people", "architecture"],
    summary: "Bronze figures leaping beside Singapore River bridge at late afternoon",
    role: "cover_candidate",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / alantankenghoe",
  },
  {
    file: "49.jpg",
    url: "https://live.staticflickr.com/4083/5063704941_240a3182b4_b.jpg",
    capturedAt: "2026:03:15 13:20:00",
    city: "Singapore",
    lat: 1.2994,
    lon: 103.8455,
    themes: ["transit", "quiet_moments"],
    summary: "Iconic 'No durians' sign mounted inside Singapore MRT station",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Andrea Schaffer",
  },
  // CULL 6: Burst duplicate of 49.jpg (+4s)
  {
    file: "50.jpg",
    duplicateOf: "49.jpg",
    cropShift: true,
    capturedAt: "2026:03:15 13:20:04",
    city: "Singapore",
    lat: 1.2994,
    lon: 103.8455,
    themes: ["transit"],
    summary: "Near-duplicate burst shot of the MRT station signage 4 seconds later",
    role: "cut",
    cutReason: "burst_duplicate",
    camera: "iphone",
    credit: "Flickr / Andrea Schaffer (burst variant)",
  },
  {
    file: "51.jpg",
    url: "https://images.unsplash.com/photo-1582979512210-99b6a53386f9?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:03:26 10:12:33",
    city: "Singapore",
    lat: 1.2818,
    lon: 103.8446,
    themes: ["food"],
    summary: "Bright citrus peel texture and morning market fruit crate",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Mae Mu",
  },

  // APR - TOKYO (6 more: 5 keepers + 1 tall mobile receipt screenshot cull)
  {
    file: "52.jpg",
    url: "https://images.unsplash.com/photo-1536098561742-ca998e48cbcc?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:08 18:42:10",
    city: "Tokyo",
    lat: 35.6586,
    lon: 139.7454,
    themes: ["architecture", "trips"],
    summary: "Tokyo skyline rising into violet evening twilight",
    role: "cover_candidate",
    camera: "iphone",
    credit: "Unsplash / Louie Martinez",
  },
  {
    file: "53.jpg",
    url: "https://images.unsplash.com/photo-1557872943-16a5ac26437e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:09 19:15:24",
    city: "Tokyo",
    lat: 35.6912,
    lon: 139.7011,
    themes: ["food"],
    summary: "Rich tonkotsu ramen bowl with chashu and soft-boiled egg at counter",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Michele Blackwell",
  },
  {
    file: "54.jpg",
    url: "https://live.staticflickr.com/3065/4563388587_5b6bf512b4_b.jpg",
    capturedAt: "2026:04:11 22:04:15",
    city: "Tokyo",
    lat: 35.6940,
    lon: 139.7028,
    themes: ["transit", "trips"],
    summary: "Shinjuku neon street signs glowing above evening pedestrians",
    role: "supporting",
    camera: "ricoh",
    license: "CC BY 2.0",
    credit: "Flickr / kevinpoh",
  },
  {
    file: "55.jpg",
    url: "https://live.staticflickr.com/8895/18252015442_680d6f4c1b_b.jpg",
    capturedAt: "2026:04:13 08:20:55",
    city: "Tokyo",
    lat: 35.6812,
    lon: 139.7671,
    themes: ["transit", "architecture"],
    summary: "Red brick facade and commuters outside Tokyo Station",
    role: "hero",
    camera: "fuji",
    license: "CC BY-SA 2.0",
    credit: "Flickr / IQRemix",
  },
  {
    file: "56.jpg",
    url: "https://live.staticflickr.com/7070/6990126685_1f89590915_b.jpg",
    capturedAt: "2026:04:15 16:33:42",
    city: "Tokyo",
    lat: 35.6619,
    lon: 139.7037,
    themes: ["people", "transit"],
    summary: "Vertical street candid along sunlit Tokyo avenue",
    role: "cover_candidate",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / kevin dooley",
  },
  {
    file: "57.jpg",
    url: "https://images.unsplash.com/photo-1553621042-f6e147245754?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:04:16 20:10:08",
    city: "Tokyo",
    lat: 35.6650,
    lon: 139.7702,
    themes: ["food"],
    summary: "Assorted nigiri and hand-rolled sushi arranged on dark ceramic tray",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Mahmoud Fawzy",
  },
  // CULL 7: Tall mobile receipt screenshot (640x1386, aspectRatio 0.462 < 0.52)
  {
    file: "58.jpg",
    url: "https://live.staticflickr.com/5252/5466878315_f5601f5070_b.jpg",
    screenshotCrop: true,
    capturedAt: "2026:04:17 21:40:12",
    city: "Tokyo",
    lat: 35.6590,
    lon: 139.7015,
    themes: ["food"],
    summary: "Tall mobile screen capture of itemized dinner check",
    role: "cut",
    cutReason: "receipt_or_document",
    camera: "none",
    license: "CC BY 2.0",
    credit: "Flickr / Dan4th (screenshot crop)",
  },

  // MAY - KYOTO (6 more keepers)
  {
    file: "59.jpg",
    url: "https://images.unsplash.com/photo-1492571350019-22de08371fd3?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:02 17:12:40",
    city: "Kyoto",
    lat: 34.9949,
    lon: 135.7850,
    themes: ["architecture", "trips"],
    summary: "Traditional five-story pagoda silhouetted above quiet tiled rooftops",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / Su San Lee",
  },
  {
    file: "60.jpg",
    url: "https://live.staticflickr.com/7015/6439821355_b90ff50d43_b.jpg",
    capturedAt: "2026:05:03 10:25:19",
    city: "Kyoto",
    lat: 35.0042,
    lon: 135.7751,
    themes: ["architecture", "quiet_moments"],
    summary: "Timber-framed Kyoto old town lane in soft overcast morning light",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Ari Helminen",
  },
  {
    file: "61.jpg",
    url: "https://live.staticflickr.com/7150/6439850515_c97f221392_b.jpg",
    capturedAt: "2026:05:04 17:52:03",
    city: "Kyoto",
    lat: 35.0033,
    lon: 135.7782,
    themes: ["trips", "architecture"],
    summary: "Gion alley glowing with paper lanterns before dinner service",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Ari Helminen",
  },
  {
    file: "62.jpg",
    url: "https://live.staticflickr.com/3144/2952044780_73023b0022_b.jpg",
    capturedAt: "2026:05:05 09:10:44",
    city: "Kyoto",
    lat: 35.0081,
    lon: 135.7704,
    themes: ["quiet_moments", "architecture"],
    summary: "Vertical frame of sunlit Kyoto backstreet and bicycle",
    role: "cover_candidate",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / MIKI Yoshihito",
  },
  {
    file: "63.jpg",
    url: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:05:06 15:18:22",
    city: "Kyoto",
    lat: 35.0120,
    lon: 135.7685,
    themes: ["food", "quiet_moments"],
    summary: "Chilled glass of amber iced tea resting on sunlit wooden cafe table",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Jennifer Pallian",
  },
  {
    file: "64.jpg",
    url: "https://live.staticflickr.com/1742/40917320990_08f609116b_b.jpg",
    capturedAt: "2026:05:07 14:04:51",
    city: "Kyoto",
    lat: 34.9985,
    lon: 135.7810,
    themes: ["people", "trips"],
    summary: "Pedestrian walking past dark cedar facade in historic Kyoto",
    role: "supporting",
    camera: "ricoh",
    license: "CC BY-SA 2.0",
    credit: "Flickr / yuseokoh",
  },

  // JUN - TAIPEI (6 more: 5 keepers + 1 burst duplicate cull)
  {
    file: "65.jpg",
    url: "https://live.staticflickr.com/5605/31459503895_6f04d933a5_b.jpg",
    capturedAt: "2026:06:11 19:45:10",
    city: "Taipei",
    lat: 25.0339,
    lon: 121.5645,
    themes: ["architecture", "trips"],
    summary: "Taipei 101 spire illuminated against deep blue twilight sky",
    role: "hero",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / Taiwan Scenery Gallery",
  },
  {
    file: "66.jpg",
    url: "https://live.staticflickr.com/2950/15282787767_6ed2807903_b.jpg",
    capturedAt: "2026:06:12 20:30:11",
    city: "Taipei",
    lat: 25.0304,
    lon: 121.5543,
    themes: ["food", "trips"],
    summary: "Glowing food stall signs and crowded evening aisle at Tonghua Night Market",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / damonjah",
  },
  // CULL 8: Burst duplicate of 66.jpg (+2s)
  {
    file: "67.jpg",
    duplicateOf: "66.jpg",
    cropShift: true,
    capturedAt: "2026:06:12 20:30:13",
    city: "Taipei",
    lat: 25.0304,
    lon: 121.5543,
    themes: ["food", "trips"],
    summary: "Near-duplicate burst frame at Tonghua Night Market 2 seconds later",
    role: "cut",
    cutReason: "burst_duplicate",
    camera: "iphone",
    credit: "Flickr / damonjah (burst variant)",
  },
  {
    file: "68.jpg",
    url: "https://live.staticflickr.com/7090/7297818812_ec9ba797ae_b.jpg",
    capturedAt: "2026:06:13 10:15:32",
    city: "Taipei",
    lat: 25.0434,
    lon: 121.5067,
    themes: ["food", "quiet_moments"],
    summary: "Roaster jars and vintage glass counter at Fong Da Coffee in Ximending",
    role: "supporting",
    camera: "fuji",
    license: "CC BY-SA 2.0",
    credit: "Flickr / macabrephotographer",
  },
  {
    file: "69.jpg",
    url: "https://live.staticflickr.com/3410/3617649801_6f3b40ca0e_b.jpg",
    capturedAt: "2026:06:14 16:22:18",
    city: "Taipei",
    lat: 25.0418,
    lon: 121.5435,
    themes: ["transit", "architecture"],
    summary: "Vertical Taipei street scene with scooters and layered shopfronts",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / digi0712",
  },
  {
    file: "70.jpg",
    url: "https://live.staticflickr.com/2679/4253116684_3468154cd3_b.jpg",
    capturedAt: "2026:06:15 12:40:05",
    city: "Taipei",
    lat: 25.0338,
    lon: 121.5295,
    themes: ["food"],
    summary: "Steaming bamboo basket of soup dumplings lifted by chopsticks",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / avlxyz",
  },

  // JUL - PENANG & SINGAPORE COASTAL (5 more: 4 keepers + 1 motion_blur cull)
  {
    file: "71.jpg",
    url: "https://images.unsplash.com/photo-1505118380757-91f5f5632de0?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:07:10 11:05:22",
    city: "Penang",
    lat: 5.4712,
    lon: 100.2491,
    themes: ["nature"],
    summary: "Overhead view of turquoise ocean waves breaking in white foam",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Jeremy Bishop",
  },
  {
    file: "72.jpg",
    url: "https://live.staticflickr.com/7698/17142507668_a3cb71db12_b.jpg",
    capturedAt: "2026:07:13 17:38:40",
    city: "Penang",
    lat: 5.4158,
    lon: 100.3310,
    themes: ["people", "trips"],
    summary: "Candid vertical street portrait in warm late-afternoon Penang light",
    role: "cover_candidate",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / Johnragai-Moment Catcher",
  },
  {
    file: "73.jpg",
    url: "https://live.staticflickr.com/1684/24534235809_f40d28d897_b.jpg",
    capturedAt: "2026:07:18 18:52:14",
    city: "Penang",
    lat: 5.4770,
    lon: 100.2440,
    themes: ["nature", "quiet_moments"],
    summary: "Amber sunset reflection stretching across wet coastal tide line",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / mark sebastian",
  },
  // CULL 9: Motion-blurred evening frame
  {
    file: "74.jpg",
    url: "https://live.staticflickr.com/4116/4766884629_56408b5d42_b.jpg",
    blurAmount: 16,
    capturedAt: "2026:07:22 21:14:09",
    city: "Singapore",
    lat: 1.2810,
    lon: 103.8540,
    themes: ["transit"],
    summary: "Motion-blurred street lights captured while stepping off bus",
    role: "cut",
    cutReason: "motion_blur",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / rjshade (blurred sample)",
  },
  {
    file: "75.jpg",
    url: "https://live.staticflickr.com/2442/4076455959_e1deffac02_b.jpg",
    capturedAt: "2026:07:26 17:45:30",
    city: "Singapore",
    lat: 1.3041,
    lon: 103.9140,
    themes: ["people"],
    summary: "Friends laughing side by side outdoors in warm golden sunlight",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / eflon",
  },

  // AUG - SINGAPORE & TOKYO SUMMER (6 more: 5 keepers + 1 receipt cull)
  {
    file: "76.jpg",
    url: "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:08:05 21:10:18",
    city: "Singapore",
    lat: 1.2945,
    lon: 103.8535,
    themes: ["food", "people"],
    summary: "Warm tungsten bulbs glowing inside lively neighborhood bistro bar",
    role: "hero",
    camera: "iphone",
    credit: "Unsplash / Louis Hansel",
  },
  {
    file: "77.jpg",
    url: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:08:09 20:22:45",
    city: "Singapore",
    lat: 1.2804,
    lon: 103.8448,
    themes: ["food"],
    summary: "Shared charred platter on wooden dinner table with side dishes",
    role: "supporting",
    camera: "iphone",
    credit: "Unsplash / Jose Ignacio Pompé",
  },
  {
    file: "78.jpg",
    url: "https://live.staticflickr.com/3735/19790960376_3fe076211b_b.jpg",
    capturedAt: "2026:08:16 18:40:12",
    city: "Singapore",
    lat: 1.2862,
    lon: 103.8545,
    themes: ["architecture", "trips"],
    summary: "Singapore financial district towers mirrored in calm harbor water",
    role: "supporting",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / Juliana Chong",
  },
  {
    file: "79.jpg",
    url: "https://live.staticflickr.com/5546/12640239264_ae3e5b7a05_b.jpg",
    capturedAt: "2026:08:19 16:05:50",
    city: "Tokyo",
    lat: 35.6762,
    lon: 139.6503,
    themes: ["people", "trips"],
    summary: "Friend smiling with camera raised during afternoon walk",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Georgie Pauwels",
  },
  {
    file: "80.jpg",
    url: "https://live.staticflickr.com/209/512069558_17997ac3f3_b.jpg",
    capturedAt: "2026:08:27 19:50:11",
    city: "Tokyo",
    lat: 35.6902,
    lon: 139.7042,
    themes: ["food"],
    summary: "Spicy miso ramen bowl topped with scallions and nori in warm cafe light",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / avlxyz",
  },
  // CULL 10: Paper receipt
  {
    file: "81.jpg",
    url: "https://live.staticflickr.com/6184/6144158811_e3f26acc60_b.jpg",
    capturedAt: "2026:08:28 21:05:19",
    city: "Singapore",
    lat: 1.2985,
    lon: 103.8565,
    themes: ["food"],
    summary: "Printed cafe paper receipt left on wooden tabletop",
    role: "cut",
    cutReason: "receipt_or_document",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / vxla",
  },

  // SEP - TOKYO & SINGAPORE (5 more: 4 keepers + 1 tall mobile screenshot cull)
  // CULL 11: Tall mobile screenshot (640x1386, aspectRatio 0.462 < 0.52)
  {
    file: "82.jpg",
    url: "https://live.staticflickr.com/192/502879630_e17c6e4355_b.jpg",
    screenshotCrop: true,
    capturedAt: "2026:09:03 13:10:42",
    city: "Singapore",
    lat: 1.2831,
    lon: 103.8512,
    themes: ["food"],
    summary: "Tall mobile screen capture of lunch bill receipt",
    role: "cut",
    cutReason: "receipt_or_document",
    camera: "none",
    license: "CC BY 2.0",
    credit: "Flickr / rick (screenshot crop)",
  },
  {
    file: "83.jpg",
    url: "https://live.staticflickr.com/3307/4588113959_2771292ff8_b.jpg",
    capturedAt: "2026:09:08 08:15:22",
    city: "Singapore",
    lat: 1.3331,
    lon: 103.7422,
    themes: ["transit", "architecture"],
    summary: "Elevated Singapore MRT tracks and curved station canopy at morning rush",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / vishwaant",
  },
  {
    file: "84.jpg",
    url: "https://live.staticflickr.com/7067/14132204663_6b24a0ce09_b.jpg",
    capturedAt: "2026:09:12 07:55:10",
    city: "Tokyo",
    lat: 35.6814,
    lon: 139.7661,
    themes: ["transit", "architecture"],
    summary: "Marunouchi station dome and morning commuters passing below",
    role: "supporting",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / *_*" ,
  },
  {
    file: "85.jpg",
    url: "https://live.staticflickr.com/6107/6287147411_821c67908c_b.jpg",
    capturedAt: "2026:09:20 15:30:18",
    city: "Singapore",
    lat: 1.3032,
    lon: 103.8342,
    themes: ["food", "quiet_moments"],
    summary: "Two ceramic mugs of steamed milk and espresso on afternoon table",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Stephan Rosger",
  },
  {
    file: "86.jpg",
    url: "https://live.staticflickr.com/3846/14393569316_1b6ae87c7d_b.jpg",
    capturedAt: "2026:09:24 18:05:33",
    city: "Tokyo",
    lat: 35.6625,
    lon: 139.6989,
    themes: ["transit", "people"],
    summary: "Vertical dusk view of neighborhood Tokyo crossing and power lines",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / Jun Ueta",
  },

  // OCT - PENANG & KYOTO AUTUMN (6 more: 5 keepers + 1 burst duplicate cull)
  {
    file: "87.jpg",
    url: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:10:06 07:20:15",
    city: "Kyoto",
    lat: 35.0600,
    lon: 135.7510,
    themes: ["nature", "trips"],
    summary: "Golden morning sunbeams breaking across misty wooded hills",
    role: "hero",
    camera: "fuji",
    credit: "Unsplash / David Marcu",
  },
  {
    file: "88.jpg",
    url: "https://live.staticflickr.com/4081/4766040253_a1f14befff_b.jpg",
    capturedAt: "2026:10:11 16:40:28",
    city: "Kyoto",
    lat: 34.9948,
    lon: 135.7850,
    themes: ["architecture", "trips"],
    summary: "Kiyomizu-dera wooden terrace overlooking Kyoto hills at golden hour",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Pavel ahmed",
  },
  {
    file: "89.jpg",
    url: "https://live.staticflickr.com/4056/4610120613_322934cb1a_b.jpg",
    capturedAt: "2026:10:14 09:12:00",
    city: "Kyoto",
    lat: 34.9672,
    lon: 135.7728,
    themes: ["architecture", "nature"],
    summary: "Sun-dappled red torii gate path winding into wooded hillside",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / np&djjewell",
  },
  // CULL 12: Burst duplicate of 89.jpg (+5s)
  {
    file: "90.jpg",
    duplicateOf: "89.jpg",
    cropShift: true,
    capturedAt: "2026:10:14 09:12:05",
    city: "Kyoto",
    lat: 34.9672,
    lon: 135.7728,
    themes: ["architecture", "nature"],
    summary: "Near-duplicate burst frame along the torii path 5 seconds later",
    role: "cut",
    cutReason: "burst_duplicate",
    camera: "iphone",
    credit: "Flickr / np&djjewell (burst variant)",
  },
  {
    file: "91.jpg",
    url: "https://live.staticflickr.com/3263/3083401718_78dca0f54f_b.jpg",
    capturedAt: "2026:10:21 15:18:44",
    city: "Kyoto",
    lat: 35.0048,
    lon: 135.7749,
    themes: ["quiet_moments", "architecture"],
    summary: "Vertical study of stone pavement and timber latticed Kyoto windows",
    role: "supporting",
    camera: "ricoh",
    license: "CC BY 2.0",
    credit: "Flickr / James Trosh",
  },
  {
    file: "92.jpg",
    url: "https://live.staticflickr.com/3945/15539492600_1ed493d6b8_b.jpg",
    capturedAt: "2026:10:26 11:30:12",
    city: "Penang",
    lat: 5.4152,
    lon: 100.3368,
    themes: ["architecture", "trips"],
    summary: "Weathered pastel plaster facade and arched windows in George Town",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Phalinn Ooi",
  },

  // NOV - TAIPEI & SINGAPORE (4 more keepers)
  {
    file: "93.jpg",
    url: "https://live.staticflickr.com/7608/27086603550_2c4d710fd6_b.jpg",
    capturedAt: "2026:11:05 18:40:19",
    city: "Taipei",
    lat: 25.0335,
    lon: 121.5648,
    themes: ["architecture", "trips"],
    summary: "Wide Taipei city skyline glowing beneath amber dusk clouds",
    role: "hero",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / fish0835",
  },
  {
    file: "94.jpg",
    url: "https://live.staticflickr.com/7154/6475629573_f4317f035e_b.jpg",
    capturedAt: "2026:11:09 05:52:08",
    city: "Taipei",
    lat: 25.0442,
    lon: 121.5190,
    themes: ["transit", "quiet_moments"],
    summary: "Quiet Taipei avenue in cool predawn blue before morning traffic",
    role: "cover_candidate",
    camera: "fuji",
    license: "CC BY 2.0",
    credit: "Flickr / gstrosaker",
  },
  {
    file: "95.jpg",
    url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1400&q=85",
    capturedAt: "2026:11:14 16:05:30",
    city: "Taipei",
    lat: 25.1740,
    lon: 121.5320,
    themes: ["nature", "trips"],
    summary: "Rugged mountain ridge rising above drifting valley mist",
    role: "supporting",
    camera: "fuji",
    credit: "Unsplash / Kalen Emsley",
  },
  {
    file: "96.jpg",
    url: "https://live.staticflickr.com/7277/7635420564_294dacea21_b.jpg",
    capturedAt: "2026:11:24 14:15:40",
    city: "Singapore",
    lat: 1.2952,
    lon: 103.8501,
    themes: ["quiet_moments", "people"],
    summary: "Open paperback book resting on sunlit wooden cafe table",
    role: "supporting",
    camera: "iphone",
    license: "CC BY-SA 2.0",
    credit: "Flickr / christian.senger",
  },

  // DEC - TOKYO & SINGAPORE YEAR-END (4 frames: 3 keepers + 1 underexposed? Wait: check total!)
  // Wait: let's count keepers and culls carefully!
  // Above we had 11 culls so far (06, 10, 20, 31, 41, 50, 58, 67, 74, 81, 82, 90 -> that's ALREADY 12 culls!!).
  // Let's double-check:
  // 06 (burst), 10 (receipt), 20 (blur), 31 (underexposed), 41 (screenshot), 50 (burst),
  // 58 (screenshot), 67 (burst), 74 (blur), 81 (receipt), 82 (screenshot), 90 (burst) = 12 culls!
  // Wait: the brief asked for: `role: "cut"` with `burst_duplicate`, `receipt_or_document`, `motion_blur`, `underexposed`, plus mobile screenshot tall dimensions on 2-3 culls.
  // If we swap 81 (receipt) or 90 -> let's make 97 an underexposed cull and keep 81 as a keeper or keep 12 culls exact! Wait: 06, 10, 20, 31, 41, 50, 58, 67, 74, 82, 90, 97 = 12 culls (4 burst, 4 receipt/3 screenshots, 2 blur, 2 underexposed)!
  // Let's make 81 a keeper (e.g. Singapore coffee or dinner with friends) and 97 our second `underexposed` cull in Dec!
  {
    file: "97.jpg",
    url: "https://live.staticflickr.com/4084/5087135517_8e33d72bb5_b.jpg",
    darken: true,
    capturedAt: "2026:12:04 23:48:12",
    city: "Singapore",
    lat: 1.2812,
    lon: 103.8515,
    themes: ["architecture"],
    summary: "Severely underexposed late-night riverside pocket shot",
    role: "cut",
    cutReason: "underexposed",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / Jo@net (darkened sample)",
  },
  {
    file: "98.jpg",
    url: "https://live.staticflickr.com/3734/11495595956_526b6c89d3_b.jpg",
    capturedAt: "2026:12:12 19:20:45",
    city: "Tokyo",
    lat: 35.6654,
    lon: 139.7095,
    themes: ["trips", "transit"],
    summary: "Winter avenue trees draped in warm gold December illuminations in Omotesando",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / *_*" ,
  },
  {
    file: "99.jpg",
    url: "https://live.staticflickr.com/2846/11495183296_44420a2aa1_b.jpg",
    capturedAt: "2026:12:18 20:15:30",
    city: "Tokyo",
    lat: 35.6438,
    lon: 139.6989,
    themes: ["nature", "quiet_moments"],
    summary: "Vertical winter reflection of glowing canal-side trees along Meguro River",
    role: "cover_candidate",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / *_*" ,
  },
  {
    file: "100.jpg",
    url: "https://live.staticflickr.com/3922/14470639002_2681c481b4_b.jpg",
    capturedAt: "2026:12:30 21:10:00",
    city: "Singapore",
    lat: 1.2965,
    lon: 103.8548,
    themes: ["people", "food"],
    summary: "Year-end dinner gathering with friends sharing late-night plates",
    role: "hero",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / mripp",
  },
];

// Replace 81.jpg with a keeper (Friends / Dim Sum in Singapore) so total culls = exact 12, keepers = exact 88.
const idx81 = PHOTO_SPECS.findIndex((s) => s.file === "81.jpg");
if (idx81 !== -1) {
  PHOTO_SPECS[idx81] = {
    file: "81.jpg",
    url: "https://live.staticflickr.com/4059/4266263181_ce28af8af8_b.jpg",
    capturedAt: "2026:08:28 12:15:19",
    city: "Singapore",
    lat: 1.2815,
    lon: 103.8445,
    themes: ["food", "people"],
    summary: "Steamed dim sum baskets arranged across bustling lunch table",
    role: "supporting",
    camera: "iphone",
    license: "CC BY 2.0",
    credit: "Flickr / snowpea&bokchoi",
  };
}

function toDmsRational(degFloat) {
  const abs = Math.abs(degFloat);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.min(5999, Math.round((minFloat - min) * 60 * 100));
  return [
    [deg, 1],
    [min, 1],
    [sec, 100],
  ];
}

function getCameraTags(camera) {
  if (camera === "iphone") {
    return { make: "Apple", model: "iPhone 16 Pro" };
  }
  if (camera === "fuji") {
    return { make: "FUJIFILM", model: "X100VI" };
  }
  if (camera === "ricoh") {
    return { make: "RICOH IMAGING COMPANY, LTD.", model: "RICOH GR IIIx" };
  }
  return null;
}

function embedExif(jpegBuffer, spec, width, height) {
  const cameraTags = getCameraTags(spec.camera);
  const zeroth = {
    [piexif.ImageIFD.Orientation]: 1,
    [piexif.ImageIFD.DateTime]: spec.capturedAt,
  };
  if (cameraTags) {
    zeroth[piexif.ImageIFD.Make] = cameraTags.make;
    zeroth[piexif.ImageIFD.Model] = cameraTags.model;
  }

  const exifObj = {
    "0th": zeroth,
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

async function fetchImageBuffer(spec, fallbackPool) {
  const candidates = [spec.url, spec.fallbackUrl].filter(Boolean);
  for (const candidate of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(candidate, {
          headers: { "User-Agent": "YearzineDemoBuilder/1.0" },
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          const contentType = res.headers.get("content-type") ?? "";
          if (contentType.startsWith("image/")) {
            return {
              buffer: Buffer.from(await res.arrayBuffer()),
              sourceUrl: candidate,
              detailCrop: false,
            };
          }
        }
      } catch {
        // Retry once on transient network errors
      }
    }
  }

  // Photographic detail-crop fallback from already-fetched real images in the pool
  if (fallbackPool.length > 0) {
    const donor = fallbackPool[fallbackPool.length - 1];
    return {
      buffer: donor.buffer,
      sourceUrl: `detail-crop-of-${donor.file}`,
      detailCrop: true,
    };
  }
  throw new Error(`Failed to fetch photo for ${spec.file} (${spec.url})`);
}

async function processSpec(spec, rawBuffer, sourceUrl, detailCrop) {
  const outPath = path.join(OUT_DIR, spec.file);
  let pipeline = sharp(rawBuffer).rotate();
  const meta = await pipeline.metadata();

  if (detailCrop && meta.width && meta.height) {
    const cropW = Math.max(200, Math.round(meta.width * 0.65));
    const cropH = Math.max(200, Math.round(meta.height * 0.65));
    const left = Math.max(0, Math.round((meta.width - cropW) * 0.6));
    const top = Math.max(0, Math.round((meta.height - cropH) * 0.4));
    pipeline = pipeline.extract({ left, top, width: cropW, height: cropH });
  } else if (spec.cropShift && meta.width && meta.height) {
    // Shift crop by ~2.5% to simulate a handheld burst frame seconds later.
    const left = Math.max(1, Math.round(meta.width * 0.025));
    const top = Math.max(1, Math.round(meta.height * 0.02));
    pipeline = pipeline.extract({
      left,
      top,
      width: meta.width - left * 2,
      height: meta.height - top * 2,
    });
  }

  if (spec.screenshotCrop) {
    // Tall mobile screenshot proportions (640x1386 -> 0.462 aspect ratio < 0.52)
    pipeline = pipeline.resize({
      width: 640,
      height: 1386,
      fit: "cover",
      position: "centre",
    });
  } else {
    pipeline = pipeline.resize({
      width: 1400,
      height: 1400,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  if (spec.blurAmount) {
    pipeline = pipeline.blur(spec.blurAmount);
  }
  if (spec.darken) {
    pipeline = pipeline.modulate({ brightness: 0.18, saturation: 0.6 });
  }

  const processedBuffer = await pipeline.toBuffer();
  let { data: processedJpeg, info } = await sharp(processedBuffer)
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  // Keep each file lean (target <= 220 KB) so repo & Docker stay fast.
  if (processedJpeg.length > 220 * 1024) {
    ({ data: processedJpeg, info } = await sharp(processedBuffer)
      .jpeg({ quality: 70, mozjpeg: true })
      .toBuffer({ resolveWithObject: true }));
  }

  const withExif = embedExif(processedJpeg, spec, info.width, info.height);
  await fs.writeFile(outPath, withExif);

  // Verify exifr reads back capturedAt, GPS, and Make cleanly.
  const parsed = await exifr.parse(withExif, { gps: true });
  if (!parsed?.DateTimeOriginal || typeof parsed?.latitude !== "number") {
    throw new Error(`EXIF verification failed for ${spec.file}`);
  }
  if (spec.camera === "iphone" && parsed?.Make !== "Apple") {
    throw new Error(`Apple EXIF Make verification failed for ${spec.file}`);
  }

  return {
    file: spec.file,
    width: info.width,
    height: info.height,
    bytes: withExif.length,
    sourceUrl,
  };
}

async function main() {
  const keepers = PHOTO_SPECS.filter((s) => s.role !== "cut");
  const cuts = PHOTO_SPECS.filter((s) => s.role === "cut");
  if (PHOTO_SPECS.length !== 100 || keepers.length !== 88 || cuts.length !== 12) {
    throw new Error(
      `Expected 100 photos (88 keepers + 12 cuts), got ${PHOTO_SPECS.length} (${keepers.length} keepers + ${cuts.length} cuts)`,
    );
  }

  await fs.mkdir(OUT_DIR, { recursive: true });

  const primarySpecs = PHOTO_SPECS.filter((s) => !s.duplicateOf);
  const burstSpecs = PHOTO_SPECS.filter((s) => s.duplicateOf);

  const resultsByFile = new Map();
  const fallbackPool = [];
  let cursor = 0;

  async function worker() {
    while (cursor < primarySpecs.length) {
      const spec = primarySpecs[cursor++];
      const fetched = await fetchImageBuffer(spec, fallbackPool);
      if (!fetched.detailCrop && fallbackPool.length < 12) {
        fallbackPool.push({ file: spec.file, buffer: fetched.buffer });
      }
      const res = await processSpec(
        spec,
        fetched.buffer,
        fetched.sourceUrl,
        fetched.detailCrop,
      );
      resultsByFile.set(spec.file, res);
      console.log(
        `[demo] ${spec.file} (${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(0)} KB, ${spec.camera}) -> ${spec.city} ${spec.capturedAt}`,
      );
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, primarySpecs.length) }, () =>
      worker(),
    ),
  );

  // Process burst duplicates after their source images exist on disk.
  for (const spec of burstSpecs) {
    const rawBuffer = await fs.readFile(path.join(OUT_DIR, spec.duplicateOf));
    const res = await processSpec(
      spec,
      rawBuffer,
      `burst-of-${spec.duplicateOf}`,
      false,
    );
    resultsByFile.set(spec.file, res);
    console.log(
      `[demo] ${spec.file} (${res.width}x${res.height}, ${(res.bytes / 1024).toFixed(0)} KB, burst) -> ${spec.city} ${spec.capturedAt}`,
    );
  }

  const attribution = [];
  const manifest = {};

  for (const spec of PHOTO_SPECS) {
    const res = resultsByFile.get(spec.file);
    attribution.push({
      file: spec.file,
      sourceUrl: res.sourceUrl,
      credit: spec.credit,
      license: spec.license ?? "Unsplash License",
    });

    manifest[spec.file] = {
      city: spec.city,
      themes: spec.themes,
      summary: spec.summary,
      role: spec.role,
      cutReason: spec.cutReason ?? null,
    };
  }

  await fs.writeFile(
    path.join(OUT_DIR, "attribution.json"),
    JSON.stringify(attribution, null, 2),
  );
  await fs.writeFile(
    path.join(OUT_DIR, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );

  const iphoneCount = PHOTO_SPECS.filter((s) => s.camera === "iphone").length;
  console.log(
    `\nBuilt ${PHOTO_SPECS.length} demo photos (${keepers.length} keepers, ${cuts.length} cuts, ${iphoneCount} iPhone EXIF) in ${OUT_DIR}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
