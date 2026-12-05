import type { GeoPoint } from "./schema";

interface CityEntry {
  name: string;
  lat: number;
  lon: number;
}

const CITIES: CityEntry[] = [
  { name: "Singapore", lat: 1.2897, lon: 103.8501 },
  { name: "Penang", lat: 5.4141, lon: 100.3288 },
  { name: "Kuala Lumpur", lat: 3.139, lon: 101.6869 },
  { name: "Malacca", lat: 2.1896, lon: 102.2501 },
  { name: "Johor Bahru", lat: 1.4927, lon: 103.7414 },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503 },
  { name: "Kyoto", lat: 35.0116, lon: 135.7681 },
  { name: "Osaka", lat: 34.6937, lon: 135.5023 },
  { name: "Yokohama", lat: 35.4437, lon: 139.638 },
  { name: "Sapporo", lat: 43.0618, lon: 141.3545 },
  { name: "Fukuoka", lat: 33.5902, lon: 130.4017 },
  { name: "Taipei", lat: 25.033, lon: 121.5654 },
  { name: "Tainan", lat: 22.9997, lon: 120.227 },
  { name: "Kaohsiung", lat: 22.6273, lon: 120.3014 },
  { name: "Seoul", lat: 37.5665, lon: 126.978 },
  { name: "Busan", lat: 35.1796, lon: 129.0756 },
  { name: "Bangkok", lat: 13.7563, lon: 100.5018 },
  { name: "Chiang Mai", lat: 18.7883, lon: 98.9853 },
  { name: "Phuket", lat: 7.8804, lon: 98.3923 },
  { name: "Bali", lat: -8.4095, lon: 115.1889 },
  { name: "Jakarta", lat: -6.2088, lon: 106.8456 },
  { name: "Hong Kong", lat: 22.3193, lon: 114.1694 },
  { name: "Ho Chi Minh City", lat: 10.8231, lon: 106.6297 },
  { name: "Hanoi", lat: 21.0285, lon: 105.8542 },
  { name: "Da Nang", lat: 16.0544, lon: 108.2022 },
  { name: "Manila", lat: 14.5995, lon: 120.9842 },
  { name: "Melbourne", lat: -37.8136, lon: 144.9631 },
  { name: "Sydney", lat: -33.8688, lon: 151.2093 },
  { name: "Auckland", lat: -36.8485, lon: 174.7633 },
  { name: "London", lat: 51.5072, lon: -0.1276 },
  { name: "Paris", lat: 48.8566, lon: 2.3522 },
  { name: "Berlin", lat: 52.52, lon: 13.405 },
  { name: "Amsterdam", lat: 52.3676, lon: 4.9041 },
  { name: "Zurich", lat: 47.3769, lon: 8.5417 },
  { name: "Milan", lat: 45.4642, lon: 9.19 },
  { name: "Rome", lat: 41.9028, lon: 12.4964 },
  { name: "Barcelona", lat: 41.3874, lon: 2.1686 },
  { name: "Lisbon", lat: 38.7223, lon: -9.1393 },
  { name: "Copenhagen", lat: 55.6761, lon: 12.5683 },
  { name: "Stockholm", lat: 59.3293, lon: 18.0686 },
  { name: "Reykjavik", lat: 64.1466, lon: -21.9426 },
  { name: "New York", lat: 40.7128, lon: -74.006 },
  { name: "San Francisco", lat: 37.7749, lon: -122.4194 },
  { name: "Los Angeles", lat: 34.0522, lon: -118.2437 },
  { name: "Seattle", lat: 47.6062, lon: -122.3321 },
  { name: "Chicago", lat: 41.8781, lon: -87.6298 },
  { name: "Toronto", lat: 43.6532, lon: -79.3832 },
  { name: "Vancouver", lat: 49.2827, lon: -123.1207 },
  { name: "Mexico City", lat: 19.4326, lon: -99.1332 },
  { name: "Dubai", lat: 25.2048, lon: 55.2708 },
];

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Deterministic offline reverse-geocoder.
 * Matches within 45km of known cities; otherwise returns formatted cardinal coordinates.
 * Never fabricates unverified place names.
 */
export function resolveLocationLabel(gps: GeoPoint | null): string | null {
  if (!gps) return null;

  let bestCity: string | null = null;
  let bestDist = Infinity;

  for (const city of CITIES) {
    const dist = haversineKm(gps.latitude, gps.longitude, city.lat, city.lon);
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = city.name;
    }
  }

  if (bestCity && bestDist <= 45) {
    return bestCity;
  }

  const latDir = gps.latitude >= 0 ? "N" : "S";
  const lonDir = gps.longitude >= 0 ? "E" : "W";
  return `${Math.abs(gps.latitude).toFixed(2)}°${latDir} ${Math.abs(gps.longitude).toFixed(2)}°${lonDir}`;
}
