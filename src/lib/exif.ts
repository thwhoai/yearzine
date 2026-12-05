import exifr from "exifr";

/**
 * EXIF extraction for ingested photos.
 *
 * Never throws: camera-roll exports (screenshots, messaging-app saves,
 * edited images) routinely lack EXIF, and a single bad file must not
 * abort ingestion. Missing fields come back as null.
 */

export interface ExtractedPhotoMetadata {
  /** ISO 8601 capture timestamp, or null when no usable date tag exists. */
  capturedAt: string | null;
  /** Signed decimal-degree coordinates, or null when untagged. */
  gps: { latitude: number; longitude: number } | null;
  /** Pixel width before orientation is applied, or null when unknown. */
  width: number | null;
  /** Pixel height before orientation is applied, or null when unknown. */
  height: number | null;
  /** EXIF orientation tag (1-8), or null when absent. */
  orientation: number | null;
}

const EMPTY_METADATA: ExtractedPhotoMetadata = {
  capturedAt: null,
  gps: null,
  width: null,
  height: null,
  orientation: null,
};

function toIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return null;
}

function toPositiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function toOrientation(value: unknown): number | null {
  const n = toPositiveInt(value);
  return n !== null && n <= 8 ? n : null;
}

function toGps(latitude: unknown, longitude: unknown): ExtractedPhotoMetadata["gps"] {
  if (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  ) {
    return { latitude, longitude };
  }
  return null;
}

export async function extractPhotoMetadata(
  buffer: Buffer,
  filename: string,
): Promise<ExtractedPhotoMetadata> {
  try {
    const data = await exifr.parse(buffer, {
      // Compute signed latitude/longitude from GPS tags and pick only what we use.
      gps: true,
      pick: [
        "DateTimeOriginal",
        "CreateDate",
        "ModifyDate",
        "latitude",
        "longitude",
        "ExifImageWidth",
        "ExifImageHeight",
        "PixelXDimension",
        "PixelYDimension",
        "ImageWidth",
        "ImageHeight",
        "Orientation",
      ],
    });
    if (!data) {
      return { ...EMPTY_METADATA };
    }
    return {
      capturedAt:
        toIsoTimestamp(data.DateTimeOriginal) ??
        toIsoTimestamp(data.CreateDate) ??
        toIsoTimestamp(data.ModifyDate),
      gps: toGps(data.latitude, data.longitude),
      width: toPositiveInt(
        data.ExifImageWidth ?? data.PixelXDimension ?? data.ImageWidth,
      ),
      height: toPositiveInt(
        data.ExifImageHeight ?? data.PixelYDimension ?? data.ImageHeight,
      ),
      orientation: toOrientation(data.Orientation),
    };
  } catch {
    // Unparseable or EXIF-less file; ingestion continues with null metadata.
    console.warn(`exif: no usable metadata in ${filename}`);
    return { ...EMPTY_METADATA };
  }
}
