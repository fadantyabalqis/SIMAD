export interface GeoBBox {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
}

export interface KecamatanCatalogItem {
  slug: string;
  label: string;
  norm: string;
  color: string;
  corridor: 'center' | 'west' | 'northwest' | 'north' | 'east' | 'south';
  rawBatasUrl: string;
  rawRoadUrl: string;
}

export const EXPOSEDLAND_RAW_BASE =
  'https://raw.githubusercontent.com/diskonnekted/exposedland/main/geojson/per-kecamatan';

const KECAMATAN_DEFINITIONS: Array<{
  slug: string;
  label: string;
  color: string;
  corridor: KecamatanCatalogItem['corridor'];
}> = [
  { slug: 'banjarmangu', label: 'Banjarmangu', color: '#0284c7', corridor: 'north' },
  { slug: 'banjarnegara', label: 'Banjarnegara', color: '#2563eb', corridor: 'center' },
  { slug: 'batur', label: 'Batur', color: '#7c3aed', corridor: 'north' },
  { slug: 'bawang', label: 'Bawang', color: '#059669', corridor: 'west' },
  { slug: 'kalibening', label: 'Kalibening', color: '#0d9488', corridor: 'north' },
  { slug: 'karangkobar', label: 'Karangkobar', color: '#4f46e5', corridor: 'north' },
  { slug: 'madukara', label: 'Madukara', color: '#0891b2', corridor: 'north' },
  { slug: 'mandiraja', label: 'Mandiraja', color: '#d97706', corridor: 'west' },
  { slug: 'pagedongan', label: 'Pagedongan', color: '#e11d48', corridor: 'south' },
  { slug: 'pagentan', label: 'Pagentan', color: '#9333ea', corridor: 'east' },
  { slug: 'pandanarum', label: 'Pandanarum', color: '#15803d', corridor: 'north' },
  { slug: 'pejawaran', label: 'Pejawaran', color: '#6d28d9', corridor: 'north' },
  { slug: 'punggelan', label: 'Punggelan', color: '#0f766e', corridor: 'northwest' },
  { slug: 'purwanegara', label: 'Purwanegara', color: '#ea580c', corridor: 'west' },
  { slug: 'purwareja-klampok', label: 'Purwareja Klampok', color: '#dc2626', corridor: 'west' },
  { slug: 'rakit', label: 'Rakit', color: '#16a34a', corridor: 'northwest' },
  { slug: 'sigaluh', label: 'Sigaluh', color: '#c026d3', corridor: 'east' },
  { slug: 'susukan', label: 'Susukan', color: '#b45309', corridor: 'west' },
  { slug: 'wanadadi', label: 'Wanadadi', color: '#0369a1', corridor: 'northwest' },
  { slug: 'wanayasa', label: 'Wanayasa', color: '#4338ca', corridor: 'north' },
];

export function normalizeDesaKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/^(desa|kelurahan|kel\.?)\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export function normalizeKecamatanKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/^(kecamatan|kec\.?)\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export const BANJARNEGARA_KECAMATAN_CATALOG: KecamatanCatalogItem[] = KECAMATAN_DEFINITIONS.map(
  (item) => ({
    ...item,
    norm: normalizeKecamatanKey(item.label),
    rawBatasUrl: `${EXPOSEDLAND_RAW_BASE}/${item.slug}/batas_desa.geojson`,
    rawRoadUrl: `${EXPOSEDLAND_RAW_BASE}/${item.slug}/transportasi.geojson`,
  })
);

const KEC_BY_NORM = new Map<string, KecamatanCatalogItem>(
  BANJARNEGARA_KECAMATAN_CATALOG.map((k) => [k.norm, k])
);

const KEC_BY_SLUG = new Map<string, KecamatanCatalogItem>(
  BANJARNEGARA_KECAMATAN_CATALOG.map((k) => [k.slug, k])
);

export function getKecamatanMeta(nameOrSlug: string): KecamatanCatalogItem | undefined {
  if (!nameOrSlug) return undefined;
  return KEC_BY_SLUG.get(nameOrSlug.toLowerCase()) ?? KEC_BY_NORM.get(normalizeKecamatanKey(nameOrSlug));
}

export function getKecamatanColor(nameOrSlug: string): string {
  const found = getKecamatanMeta(nameOrSlug);
  if (found) return found.color;
  const fallback = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48', '#0891b2'];
  let hash = 0;
  for (let i = 0; i < nameOrSlug.length; i++) {
    hash = (hash * 31 + nameOrSlug.charCodeAt(i)) >>> 0;
  }
  return fallback[hash % fallback.length];
}

export interface GeoDesaFeature {
  objectId: number;
  namaWilayah: string;
  kecamatanRaw: string;
  kecamatanLabel: string;
  kabupaten: string;
  normDesa: string;
  normKec: string;
  rings: Array<Array<[number, number]>>;
  centroid: { lat: number; lng: number };
  bbox: GeoBBox;
}

export interface GeoKecamatanSummary {
  label: string;
  norm: string;
  slug: string;
  count: number;
  color: string;
  bbox: GeoBBox;
  centroid: { lat: number; lng: number };
}

export interface GeoBanjarnegaraCollection {
  features: GeoDesaFeature[];
  bbox: GeoBBox;
  kecamatanList: GeoKecamatanSummary[];
  kecamatanBounds: Record<string, GeoKecamatanSummary>;
  source: 'github-per-kecamatan' | 'hybrid-fallback' | 'local-fallback';
  loadedKecamatanSlugs: string[];
  failedKecamatanSlugs: string[];
}

export interface GeoRoadFeature {
  id: string;
  kecSlug: string;
  normKec: string;
  name: string;
  roadClass: string;
  lines: Array<Array<[number, number]>>;
}

export const BANJARNEGARA_GEO_BBOX: GeoBBox = {
  minLng: 109.361515,
  maxLng: 109.917709,
  minLat: -7.536993,
  maxLat: -7.170981,
};

export function formatKecamatanLabel(raw: string): string {
  const found = getKecamatanMeta(raw);
  if (found) return found.label;
  const cleaned = (raw || '').replace(/^kec\.?\s*/i, '').trim();
  if (!cleaned) return '-';
  if (cleaned.toLowerCase() === 'purwarejaklampok') return 'Purwareja Klampok';
  return cleaned;
}

interface RawGeoFeature {
  properties?: {
    OBJECTID?: number;
    Nama_Desa_?: string;
    NAMOBJ?: string;
    REMARK?: string;
    Kecamatan?: string;
    kecamatan?: string;
    Kabupaten?: string;
    WADMKK?: string;
  };
  geometry?:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] }
    | { type: 'LineString'; coordinates: number[][] }
    | { type: 'MultiLineString'; coordinates: number[][][] }
    | { type: 'GeometryCollection'; geometries: Array<{ type: string; coordinates: unknown }> };
}

interface RawGeoFeatureCollection {
  type: string;
  features: RawGeoFeature[];
}

function perpDistance(pt: [number, number], start: [number, number], end: [number, number]): number {
  let dx = end[0] - start[0];
  let dy = end[1] - start[1];
  const mag = Math.hypot(dx, dy);
  if (mag > 0) {
    dx /= mag;
    dy /= mag;
  }
  const pvx = pt[0] - start[0];
  const pvy = pt[1] - start[1];
  const pvdot = dx * pvx + dy * pvy;
  const ax = pvx - pvdot * dx;
  const ay = pvy - pvdot * dy;
  return Math.hypot(ax, ay);
}

function simplifyDP(pts: Array<[number, number]>, eps: number): Array<[number, number]> {
  if (pts.length <= 4) return pts;
  let maxDist = 0;
  let idx = 0;
  const last = pts.length - 1;
  for (let i = 1; i < last; i++) {
    const d = perpDistance(pts[i], pts[0], pts[last]);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > eps) {
    const left = simplifyDP(pts.slice(0, idx + 1), eps);
    const right = simplifyDP(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [pts[0], pts[last]];
}

function computePolygonCentroid(ring: Array<[number, number]>): { lat: number; lng: number } {
  if (ring.length === 0) return { lat: -7.397, lng: 109.696 };
  let areaSum = 0;
  let cxSum = 0;
  let cySum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    areaSum += cross;
    cxSum += (x0 + x1) * cross;
    cySum += (y0 + y1) * cross;
  }
  if (Math.abs(areaSum) < 1e-10) {
    const avgLng = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const avgLat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    return { lat: avgLat, lng: avgLng };
  }
  const factor = 1 / (3 * areaSum);
  return {
    lng: cxSum * factor,
    lat: cySum * factor,
  };
}

function extractRings(geom: RawGeoFeature['geometry']): Array<Array<[number, number]>> {
  if (!geom) return [];
  const rawRings: number[][][] = [];
  if (geom.type === 'Polygon') {
    for (const r of geom.coordinates) rawRings.push(r);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      for (const r of poly) rawRings.push(r);
    }
  } else if (geom.type === 'GeometryCollection') {
    for (const sub of geom.geometries) {
      if (sub.type === 'Polygon' && Array.isArray(sub.coordinates)) {
        for (const r of sub.coordinates as number[][][]) rawRings.push(r);
      } else if (sub.type === 'MultiPolygon' && Array.isArray(sub.coordinates)) {
        for (const poly of sub.coordinates as number[][][][]) {
          for (const r of poly) rawRings.push(r);
        }
      }
    }
  }

  return rawRings
    .map((ring) => {
      const pairs: Array<[number, number]> = ring
        .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
        .map((pt) => [pt[0], pt[1]]);
      if (pairs.length < 3) return pairs;
      const simplified = simplifyDP(pairs, 0.00022);
      return simplified.length >= 4 ? simplified : pairs;
    })
    .filter((ring) => ring.length >= 3);
}

function extractLines(geom: RawGeoFeature['geometry']): Array<Array<[number, number]>> {
  if (!geom) return [];
  const rawLines: number[][][] = [];
  if (geom.type === 'LineString') {
    rawLines.push(geom.coordinates);
  } else if (geom.type === 'MultiLineString') {
    for (const l of geom.coordinates) rawLines.push(l);
  } else if (geom.type === 'GeometryCollection') {
    for (const sub of geom.geometries) {
      if (sub.type === 'LineString' && Array.isArray(sub.coordinates)) {
        rawLines.push(sub.coordinates as number[][]);
      } else if (sub.type === 'MultiLineString' && Array.isArray(sub.coordinates)) {
        for (const l of sub.coordinates as number[][][]) rawLines.push(l);
      }
    }
  }

  return rawLines
    .map((line) => {
      const pairs: Array<[number, number]> = line
        .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
        .map((pt) => [pt[0], pt[1]]);
      if (pairs.length < 2) return pairs;
      const simplified = simplifyDP(pairs, 0.0002);
      return simplified.length >= 2 ? simplified : pairs;
    })
    .filter((line) => line.length >= 2);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} untuk ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        const value = await worker(items[idx]);
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

function parseRawFeatures(
  rawFeatures: RawGeoFeature[],
  fallbackKecLabel?: string,
  idOffset = 0
): GeoDesaFeature[] {
  const parsed: GeoDesaFeature[] = [];
  rawFeatures.forEach((feat, index) => {
    const rings = extractRings(feat.geometry);
    if (rings.length === 0) return;

    let fMinLng = Infinity;
    let fMaxLng = -Infinity;
    let fMinLat = Infinity;
    let fMaxLat = -Infinity;

    for (const ring of rings) {
      for (const [lng, lat] of ring) {
        if (lng < fMinLng) fMinLng = lng;
        if (lng > fMaxLng) fMaxLng = lng;
        if (lat < fMinLat) fMinLat = lat;
        if (lat > fMaxLat) fMaxLat = lat;
      }
    }

    const props = feat.properties ?? {};
    const namaWilayah = (props.Nama_Desa_ ?? props.NAMOBJ ?? `Wilayah ${index + 1}`).trim();
    const kecamatanRaw = (props.kecamatan ?? props.Kecamatan ?? fallbackKecLabel ?? '-').trim();
    const kecamatanLabel = formatKecamatanLabel(kecamatanRaw);
    const normKec = normalizeKecamatanKey(kecamatanLabel);

    parsed.push({
      objectId: typeof props.OBJECTID === 'number' ? props.OBJECTID : idOffset + index + 1,
      namaWilayah,
      kecamatanRaw,
      kecamatanLabel,
      kabupaten: (props.Kabupaten ?? props.WADMKK ?? 'Banjarnegara').replace(/^Kabupaten\s+/i, '').trim(),
      normDesa: normalizeDesaKey(namaWilayah),
      normKec,
      rings,
      centroid: computePolygonCentroid(rings[0]),
      bbox: { minLng: fMinLng, maxLng: fMaxLng, minLat: fMinLat, maxLat: fMaxLat },
    });
  });
  return parsed;
}

function buildCollection(
  features: GeoDesaFeature[],
  source: GeoBanjarnegaraCollection['source'],
  loadedKecamatanSlugs: string[],
  failedKecamatanSlugs: string[]
): GeoBanjarnegaraCollection {
  // Ensure globally unique objectIds across merged kecamatan files
  const seenIds = new Set<number>();
  let nextSyntheticId = 10000;
  const dedupedFeatures = features.map((f) => {
    if (!seenIds.has(f.objectId)) {
      seenIds.add(f.objectId);
      return f;
    }
    while (seenIds.has(nextSyntheticId)) nextSyntheticId += 1;
    const assigned = nextSyntheticId++;
    seenIds.add(assigned);
    return { ...f, objectId: assigned };
  });

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const kecMap = new Map<
    string,
    {
      label: string;
      norm: string;
      slug: string;
      count: number;
      color: string;
      minLng: number;
      maxLng: number;
      minLat: number;
      maxLat: number;
      sumLat: number;
      sumLng: number;
    }
  >();

  for (const f of dedupedFeatures) {
    if (f.bbox.minLng < minLng) minLng = f.bbox.minLng;
    if (f.bbox.maxLng > maxLng) maxLng = f.bbox.maxLng;
    if (f.bbox.minLat < minLat) minLat = f.bbox.minLat;
    if (f.bbox.maxLat > maxLat) maxLat = f.bbox.maxLat;

    const meta = getKecamatanMeta(f.kecamatanLabel);
    const existing = kecMap.get(f.normKec);
    if (existing) {
      existing.count += 1;
      if (f.bbox.minLng < existing.minLng) existing.minLng = f.bbox.minLng;
      if (f.bbox.maxLng > existing.maxLng) existing.maxLng = f.bbox.maxLng;
      if (f.bbox.minLat < existing.minLat) existing.minLat = f.bbox.minLat;
      if (f.bbox.maxLat > existing.maxLat) existing.maxLat = f.bbox.maxLat;
      existing.sumLat += f.centroid.lat;
      existing.sumLng += f.centroid.lng;
    } else {
      kecMap.set(f.normKec, {
        label: meta?.label ?? f.kecamatanLabel,
        norm: f.normKec,
        slug: meta?.slug ?? f.normKec,
        count: 1,
        color: getKecamatanColor(f.kecamatanLabel),
        minLng: f.bbox.minLng,
        maxLng: f.bbox.maxLng,
        minLat: f.bbox.minLat,
        maxLat: f.bbox.maxLat,
        sumLat: f.centroid.lat,
        sumLng: f.centroid.lng,
      });
    }
  }

  const bbox =
    Number.isFinite(minLng) && Number.isFinite(maxLng)
      ? { minLng, maxLng, minLat, maxLat }
      : BANJARNEGARA_GEO_BBOX;

  const kecamatanList: GeoKecamatanSummary[] = Array.from(kecMap.values())
    .map((k) => ({
      label: k.label,
      norm: k.norm,
      slug: k.slug,
      count: k.count,
      color: k.color,
      bbox: { minLng: k.minLng, maxLng: k.maxLng, minLat: k.minLat, maxLat: k.maxLat },
      centroid: {
        lat: k.count > 0 ? k.sumLat / k.count : (k.minLat + k.maxLat) / 2,
        lng: k.count > 0 ? k.sumLng / k.count : (k.minLng + k.maxLng) / 2,
      },
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'id'));

  const kecamatanBounds: Record<string, GeoKecamatanSummary> = {};
  for (const k of kecamatanList) {
    kecamatanBounds[k.norm] = k;
  }

  return {
    features: dedupedFeatures,
    bbox,
    kecamatanList,
    kecamatanBounds,
    source,
    loadedKecamatanSlugs,
    failedKecamatanSlugs,
  };
}

let cachedPromise: Promise<GeoBanjarnegaraCollection> | null = null;

/**
 * Loads Banjarnegara per-kecamatan village boundaries from the exposedland GitHub raw repository.
 * If one or more kecamatan files fail to download, safely patches missing kecamatan from the local
 * bundled /data/peta_desa.geojson fallback so the map never breaks.
 */
export function loadBanjarnegaraGeoJson(): Promise<GeoBanjarnegaraCollection> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    const results = await mapWithConcurrency(
      BANJARNEGARA_KECAMATAN_CATALOG,
      6,
      async (kec) => {
        const raw = await fetchJsonWithTimeout<RawGeoFeatureCollection>(kec.rawBatasUrl, 8500);
        if (!raw || !Array.isArray(raw.features) || raw.features.length === 0) {
          throw new Error(`GeoJSON kosong untuk ${kec.slug}`);
        }
        return { kec, features: parseRawFeatures(raw.features, kec.label) };
      }
    );

    const mergedFeatures: GeoDesaFeature[] = [];
    const loadedSlugs: string[] = [];
    const failedKec: KecamatanCatalogItem[] = [];

    results.forEach((res, idx) => {
      const kec = BANJARNEGARA_KECAMATAN_CATALOG[idx];
      if (res.status === 'fulfilled') {
        mergedFeatures.push(...res.value.features);
        loadedSlugs.push(kec.slug);
      } else {
        failedKec.push(kec);
      }
    });

    if (failedKec.length === 0) {
      return buildCollection(mergedFeatures, 'github-per-kecamatan', loadedSlugs, []);
    }

    // Safely fill any missing kecamatan from bundled local GeoJSON
    try {
      const localRaw = await fetchJsonWithTimeout<RawGeoFeatureCollection>('/data/peta_desa.geojson', 8000);
      const localFeatures = parseRawFeatures(localRaw.features ?? [], undefined, 5000);
      const failedNorms = new Set(failedKec.map((k) => k.norm));
      const fallbackSlice =
        loadedSlugs.length === 0
          ? localFeatures
          : localFeatures.filter((f) => failedNorms.has(f.normKec));
      mergedFeatures.push(...fallbackSlice);
      const source: GeoBanjarnegaraCollection['source'] =
        loadedSlugs.length === 0 ? 'local-fallback' : 'hybrid-fallback';
      return buildCollection(
        mergedFeatures,
        source,
        loadedSlugs,
        failedKec.map((k) => k.slug)
      );
    } catch (localErr) {
      if (mergedFeatures.length > 0) {
        return buildCollection(
          mergedFeatures,
          'hybrid-fallback',
          loadedSlugs,
          failedKec.map((k) => k.slug)
        );
      }
      throw localErr;
    }
  })().catch((err) => {
    cachedPromise = null;
    throw err;
  });

  return cachedPromise;
}

const roadCacheBySlug = new Map<string, Promise<GeoRoadFeature[]>>();

/**
 * Loads official road network lines (`transportasi.geojson`) per kecamatan from exposedland raw GitHub.
 * Individual failures resolve cleanly to an empty list without throwing.
 */
export async function loadKecamatanRoads(kecNamesOrSlugs: string[]): Promise<GeoRoadFeature[]> {
  const uniqueMeta: KecamatanCatalogItem[] = [];
  const seen = new Set<string>();
  for (const key of kecNamesOrSlugs) {
    const meta = getKecamatanMeta(key);
    if (meta && !seen.has(meta.slug)) {
      seen.add(meta.slug);
      uniqueMeta.push(meta);
    }
  }
  if (uniqueMeta.length === 0) return [];

  const chunks = await Promise.all(
    uniqueMeta.map((kec) => {
      let pending = roadCacheBySlug.get(kec.slug);
      if (!pending) {
        pending = fetchJsonWithTimeout<RawGeoFeatureCollection>(kec.rawRoadUrl, 8500)
          .then((raw) => {
            if (!raw || !Array.isArray(raw.features)) return [];
            const out: GeoRoadFeature[] = [];
            raw.features.forEach((feat, idx) => {
              const lines = extractLines(feat.geometry);
              if (lines.length === 0) return;
              const props = feat.properties ?? {};
              out.push({
                id: `${kec.slug}-${props.OBJECTID ?? idx}`,
                kecSlug: kec.slug,
                normKec: kec.norm,
                name: (props.REMARK ?? props.NAMOBJ ?? 'Ruas Jalan').trim(),
                roadClass: (props.NAMOBJ ?? 'Jalan Lokal').trim(),
                lines,
              });
            });
            return out;
          })
          .catch(() => {
            roadCacheBySlug.delete(kec.slug);
            return [];
          });
        roadCacheBySlug.set(kec.slug, pending);
      }
      return pending;
    })
  );

  return chunks.flat();
}
