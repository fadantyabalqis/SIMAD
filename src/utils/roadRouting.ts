import { getKecamatanMeta, normalizeKecamatanKey } from './geojsonBanjarnegara';
import { PortalShipmentStage } from '../types/portalOrder';

export type LatLng = [number, number]; // [lat, lng]

export interface ComputedRoadRoute {
  key: string;
  coordinates: LatLng[];
  distanceKm: number;
  durationMin: number;
  source: 'osrm' | 'corridor-fallback';
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Key arterial highway junction nodes across Kabupaten Banjarnegara used as a realistic
 * road-corridor fallback whenever external OSRM routing is unavailable or timed out.
 */
const ARTERIAL_NODES: Record<string, LatLng> = {
  banjarnegara: [-7.397, 109.696],
  sigaluh: [-7.3935, 109.7545],
  madukara: [-7.3728, 109.7138],
  banjarmangu: [-7.3505, 109.6928],
  gripit: [-7.3235, 109.6982],
  karangkobar: [-7.2912, 109.7296],
  wanayasa: [-7.2562, 109.7362],
  pejawaran: [-7.2598, 109.7824],
  batur: [-7.2095, 109.8262],
  kalibening: [-7.2485, 109.6442],
  pandanarum: [-7.2392, 109.5918],
  pagentan: [-7.3268, 109.7924],
  pagedongan: [-7.4342, 109.6936],
  bawang: [-7.4032, 109.6398],
  wanadadi: [-7.3672, 109.6198],
  rakit: [-7.3992, 109.5664],
  punggelan: [-7.3292, 109.5882],
  purwanegara: [-7.4282, 109.5754],
  mandiraja: [-7.4588, 109.5142],
  purwarejaklampok: [-7.4658, 109.4426],
  susukan: [-7.4865, 109.4078],
};

const ARTERIAL_EDGES: Array<[string, string]> = [
  ['banjarnegara', 'sigaluh'],
  ['banjarnegara', 'madukara'],
  ['banjarnegara', 'banjarmangu'],
  ['banjarnegara', 'pagedongan'],
  ['banjarnegara', 'bawang'],
  ['madukara', 'banjarmangu'],
  ['madukara', 'pagentan'],
  ['sigaluh', 'pagentan'],
  ['banjarmangu', 'gripit'],
  ['gripit', 'karangkobar'],
  ['karangkobar', 'wanayasa'],
  ['karangkobar', 'pejawaran'],
  ['karangkobar', 'kalibening'],
  ['karangkobar', 'pagentan'],
  ['pejawaran', 'batur'],
  ['wanayasa', 'batur'],
  ['kalibening', 'pandanarum'],
  ['bawang', 'wanadadi'],
  ['bawang', 'purwanegara'],
  ['wanadadi', 'punggelan'],
  ['wanadadi', 'rakit'],
  ['purwanegara', 'rakit'],
  ['purwanegara', 'mandiraja'],
  ['mandiraja', 'purwarejaklampok'],
  ['purwarejaklampok', 'susukan'],
];

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function polylineDistanceKm(coords: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineKm(coords[i - 1], coords[i]);
  }
  return total;
}

function findNearestArterialNode(pt: LatLng): string {
  let bestKey = 'banjarnegara';
  let bestDist = Infinity;
  for (const [key, coord] of Object.entries(ARTERIAL_NODES)) {
    const d = haversineKm(pt, coord);
    if (d < bestDist) {
      bestDist = d;
      bestKey = key;
    }
  }
  return bestKey;
}

function shortestArterialNodeKeys(startKey: string, endKey: string): string[] {
  if (startKey === endKey) return [startKey];
  const adj = new Map<string, Array<{ to: string; w: number }>>();
  for (const [u, v] of ARTERIAL_EDGES) {
    const w = haversineKm(ARTERIAL_NODES[u], ARTERIAL_NODES[v]);
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u)!.push({ to: v, w });
    adj.get(v)!.push({ to: u, w });
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const unvisited = new Set<string>(Object.keys(ARTERIAL_NODES));
  for (const k of unvisited) {
    dist.set(k, k === startKey ? 0 : Infinity);
    prev.set(k, null);
  }

  while (unvisited.size > 0) {
    let cur: string | null = null;
    let curD = Infinity;
    for (const k of unvisited) {
      const d = dist.get(k) ?? Infinity;
      if (d < curD) {
        curD = d;
        cur = k;
      }
    }
    if (!cur || cur === endKey || !Number.isFinite(curD)) break;
    unvisited.delete(cur);
    for (const edge of adj.get(cur) ?? []) {
      if (!unvisited.has(edge.to)) continue;
      const alt = curD + edge.w;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, cur);
      }
    }
  }

  const keys: string[] = [];
  let step: string | null = endKey;
  while (step) {
    keys.unshift(step);
    step = prev.get(step) ?? null;
  }
  return keys.length > 0 ? keys : [startKey, endKey];
}

function shortestArterialChain(startKey: string, endKey: string): LatLng[] {
  return shortestArterialNodeKeys(startKey, endKey).map((k) => ARTERIAL_NODES[k]);
}

function formatArterialNodeLabel(key: string): string {
  if (key === 'gripit') return 'Simpang Gripit (Banjarmangu)';
  const meta = getKecamatanMeta(key);
  if (meta) return `Kec. ${meta.label}`;
  return `Kec. ${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/**
 * Generates a realistic checkpoint location string along the Banjarnegara arterial corridor
 * from Gudang Pusat SIMAD Banjarnegara to the destination desa matching the stage & progress.
 */
export function suggestCheckpointLocation(
  destKecamatan: string,
  destDesa: string,
  stage: PortalShipmentStage,
  progressPct: number
): string {
  const cleanDesa = destDesa.trim() || 'Desa Tujuan';
  const cleanKecMeta = getKecamatanMeta(destKecamatan);
  const cleanKecLabel =
    cleanKecMeta?.label ??
    (destKecamatan.trim() && destKecamatan !== '-' ? destKecamatan.trim() : 'Banjarnegara');

  if (stage === 'proses') {
    return 'Gudang Pusat SIMAD Banjarnegara (Sedang Diproses)';
  }
  if (stage === 'sampai') {
    return `${cleanDesa} (Kec. ${cleanKecLabel})`;
  }

  const endKey =
    cleanKecMeta?.norm && ARTERIAL_NODES[cleanKecMeta.norm]
      ? cleanKecMeta.norm
      : normalizeKecamatanKey(cleanKecLabel);
  const chainKeys = ARTERIAL_NODES[endKey]
    ? shortestArterialNodeKeys('banjarnegara', endKey)
    : ['banjarnegara'];

  const clamped = Math.max(0, Math.min(100, progressPct));
  const ratio = clamped <= 25 ? 0 : clamped >= 95 ? 1 : (clamped - 25) / 70;
  const idx = Math.min(chainKeys.length - 1, Math.max(0, Math.round(ratio * (chainKeys.length - 1))));
  const currLabel = formatArterialNodeLabel(chainKeys[idx]);
  const nextLabel = idx < chainKeys.length - 1 ? formatArterialNodeLabel(chainKeys[idx + 1]) : null;

  if (chainKeys.length <= 1) {
    return `Ruas jalan utama Kec. ${cleanKecLabel} menuju ${cleanDesa}`;
  }
  if (nextLabel) {
    return `Koridor ${currLabel} menuju ${nextLabel}`;
  }
  return `Memasuki wilayah Kec. ${cleanKecLabel} menuju ${cleanDesa}`;
}

/** Smooths corridor waypoints slightly with Chaikin corner cutting so fallback routes look organic. */
function smoothCorridor(raw: LatLng[]): LatLng[] {
  if (raw.length <= 2) return raw;
  const deduped: LatLng[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    if (haversineKm(deduped[deduped.length - 1], raw[i]) > 0.35 || i === raw.length - 1) {
      deduped.push(raw[i]);
    }
  }
  if (deduped.length <= 2) return deduped;

  const out: LatLng[] = [deduped[0]];
  for (let i = 0; i < deduped.length - 1; i++) {
    const p0 = deduped[i];
    const p1 = deduped[i + 1];
    if (i > 0) {
      out.push([p0[0] * 0.78 + p1[0] * 0.22, p0[1] * 0.78 + p1[1] * 0.22]);
    }
    if (i < deduped.length - 2) {
      out.push([p0[0] * 0.22 + p1[0] * 0.78, p0[1] * 0.22 + p1[1] * 0.78]);
    }
  }
  out.push(deduped[deduped.length - 1]);
  return out;
}

export function buildRouteKey(origin: LatLng, dest: LatLng): string {
  return `${origin[0].toFixed(4)},${origin[1].toFixed(4)}->${dest[0].toFixed(4)},${dest[1].toFixed(4)}`;
}

export function buildCorridorFallbackRoute(
  origin: LatLng,
  dest: LatLng,
  kecamatan?: string
): ComputedRoadRoute {
  const key = buildRouteKey(origin, dest);
  const startNode = findNearestArterialNode(origin);
  const metaNorm = kecamatan ? (getKecamatanMeta(kecamatan)?.norm ?? normalizeKecamatanKey(kecamatan)) : '';
  const endNode = metaNorm && ARTERIAL_NODES[metaNorm] ? metaNorm : findNearestArterialNode(dest);
  const chain = shortestArterialChain(startNode, endNode);
  const coords = smoothCorridor([origin, ...chain, dest]);
  const distanceKm = Math.max(0.5, Number((polylineDistanceKm(coords) * 1.12).toFixed(1)));
  const durationMin = Math.max(5, Math.round((distanceKm / 34) * 60));
  return {
    key,
    coordinates: coords,
    distanceKm,
    durationMin,
    source: 'corridor-fallback',
  };
}

const osrmRouteCache = new Map<string, ComputedRoadRoute>();
const inflightRequests = new Map<string, Promise<ComputedRoadRoute>>();
let activeOsrmCount = 0;
const waitQueue: Array<() => void> = [];

function acquireOsrmSlot(): Promise<void> {
  if (activeOsrmCount < 3) {
    activeOsrmCount += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeOsrmCount += 1;
      resolve();
    });
  });
}

function releaseOsrmSlot() {
  activeOsrmCount = Math.max(0, activeOsrmCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      type?: string;
      coordinates?: Array<[number, number]>;
    };
  }>;
}

export function getCachedRoadRoute(origin: LatLng, dest: LatLng): ComputedRoadRoute | undefined {
  return osrmRouteCache.get(buildRouteKey(origin, dest));
}

export function fetchRoadRoute(
  origin: LatLng,
  dest: LatLng,
  kecamatan?: string
): Promise<ComputedRoadRoute> {
  const key = buildRouteKey(origin, dest);
  const cached = osrmRouteCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const task = (async () => {
    await acquireOsrmSlot();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6500);
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${origin[1]},${origin[0]};${dest[1]},${dest[0]}?overview=simplified&geometries=geojson`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
      const data = (await res.json()) as OsrmRouteResponse;
      const route = data.routes?.[0];
      const rawCoords = route?.geometry?.coordinates;
      if (data.code !== 'Ok' || !Array.isArray(rawCoords) || rawCoords.length < 2) {
        throw new Error('OSRM geometry unavailable');
      }
      const coordinates: LatLng[] = rawCoords.map(([lng, lat]) => [lat, lng]);
      const computed: ComputedRoadRoute = {
        key,
        coordinates,
        distanceKm: Number(((route?.distance ?? 0) / 1000).toFixed(1)),
        durationMin: Math.max(3, Math.round((route?.duration ?? 0) / 60)),
        source: 'osrm',
      };
      osrmRouteCache.set(key, computed);
      return computed;
    } catch {
      return buildCorridorFallbackRoute(origin, dest, kecamatan);
    } finally {
      window.clearTimeout(timer);
      releaseOsrmSlot();
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, task);
  return task;
}

/**
 * Offsets a projected 2D polyline laterally by `offset` units (preserving anchored origin/dest tips)
 * so parallel delivery routes along the same road corridor stay visually separated instead of overlapping.
 */
export function offsetPolyline(pts: Point2D[], offset: number): Point2D[] {
  if (pts.length < 2 || Math.abs(offset) < 0.05) return pts;
  const last = pts.length - 1;
  return pts.map((pt, i) => {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(last, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return pt;
    const nx = -dy / len;
    const ny = dx / len;
    // Smooth taper right near start and end pins so lanes fan cleanly out of the hub & into the desa
    const edgeFactor = Math.min(1, i / 2.2, (last - i) / 2.2);
    return {
      x: pt.x + nx * offset * edgeFactor,
      y: pt.y + ny * offset * edgeFactor,
    };
  });
}

export function samplePolylineAtProgress(
  pts: Point2D[],
  rawT: number
): {
  point: Point2D;
  traveled: Point2D[];
  remaining: Point2D[];
  angleDeg: number;
} {
  const t = Math.max(0, Math.min(1, rawT));
  if (pts.length === 0) {
    return { point: { x: 0, y: 0 }, traveled: [], remaining: [], angleDeg: 0 };
  }
  if (pts.length === 1) {
    return { point: pts[0], traveled: [pts[0]], remaining: [pts[0]], angleDeg: 0 };
  }

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLengths.push(len);
    total += len;
  }

  if (total < 1e-4) {
    return { point: pts[0], traveled: [pts[0]], remaining: [pts[pts.length - 1]], angleDeg: 0 };
  }
  if (t <= 0) {
    const angleDeg = (Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180) / Math.PI;
    return { point: pts[0], traveled: [pts[0]], remaining: pts, angleDeg };
  }
  if (t >= 1) {
    const last = pts.length - 1;
    const angleDeg = (Math.atan2(pts[last].y - pts[last - 1].y, pts[last].x - pts[last - 1].x) * 180) / Math.PI;
    return { point: pts[last], traveled: pts, remaining: [pts[last]], angleDeg };
  }

  const target = total * t;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (acc + len >= target || i === segLengths.length - 1) {
      const localT = len > 1e-4 ? (target - acc) / len : 0;
      const a = pts[i];
      const b = pts[i + 1];
      const point = { x: a.x + (b.x - a.x) * localT, y: a.y + (b.y - a.y) * localT };
      const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      return {
        point,
        traveled: [...pts.slice(0, i + 1), point],
        remaining: [point, ...pts.slice(i + 1)],
        angleDeg,
      };
    }
    acc += len;
  }

  return { point: pts[pts.length - 1], traveled: pts, remaining: [pts[pts.length - 1]], angleDeg: 0 };
}

export function pointsToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    d += `L${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`;
  }
  return d;
}
