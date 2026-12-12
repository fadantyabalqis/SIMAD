import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MapPin,
  Layers,
  CheckCircle2,
  Clock,
  AlertCircle,
  Truck,
  Warehouse,
  Plus,
  Route as RouteIcon,
  Compass,
  Filter,
} from 'lucide-react';
import { DesaItem } from '../types/simad';
import { PortalShipmentStage } from '../types/portalOrder';
import { useTheme } from '../context/ThemeContext';
import {
  BANJARNEGARA_GEO_BBOX,
  GeoBanjarnegaraCollection,
  GeoBBox,
  GeoDesaFeature,
  GeoRoadFeature,
  getKecamatanColor,
  getKecamatanMeta,
  loadBanjarnegaraGeoJson,
  loadKecamatanRoads,
  normalizeDesaKey,
  normalizeKecamatanKey,
} from '../utils/geojsonBanjarnegara';
import {
  buildCorridorFallbackRoute,
  buildRouteKey,
  ComputedRoadRoute,
  fetchRoadRoute,
  getCachedRoadRoute,
  LatLng,
  offsetPolyline,
  Point2D,
  pointsToSvgPath,
  samplePolylineAtProgress,
} from '../utils/roadRouting';

export type MapStyleId = 'streets-v12' | 'satellite-streets-v12' | 'outdoors-v12' | 'light-v11' | 'dark-v11';

export interface MapShipmentRoute {
  orderId: number;
  orderCode: string;
  shipmentResi?: string;
  namaDesa: string;
  desaId: number;
  kecamatan: string;
  stage: PortalShipmentStage;
  progressPct: number;
  kurir?: string;
  currentLocation?: string;
  estimasiTiba?: string;
}

export const HUB_GUDANG_BANJARNEGARA = {
  lat: -7.397,
  lng: 109.696,
  label: 'Gudang SIMAD Banjarnegara',
};

const HUB_LATLNG: LatLng = [HUB_GUDANG_BANJARNEGARA.lat, HUB_GUDANG_BANJARNEGARA.lng];

const STAGE_LABEL_SHORT: Record<PortalShipmentStage, string> = {
  proses: 'Proses',
  kirim: 'Kirim',
  sampai: 'Sampai',
};

interface BanjarnegaraMapProps {
  desaList: DesaItem[];
  focusedKecamatan: string | null;
  selectedDesaId: number | null;
  onSelectDesa: (desa: DesaItem | null) => void;
  onSelectKecamatan?: (kecamatan: string | null) => void;
  heightClass?: string;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  shipments?: MapShipmentRoute[];
  selectedShipmentId?: number | null;
  onSelectShipment?: (shipment: MapShipmentRoute | null) => void;
  showActivationPins?: boolean;
  showShipmentRoutes?: boolean;
  focusedGeoDesaObjectId?: number | null;
  onGeoDataLoaded?: (collection: GeoBanjarnegaraCollection) => void;
  onAddDesaFromGeo?: (geo: GeoDesaFeature) => void;
}

const STYLE_OPTIONS: { id: MapStyleId; label: string }[] = [
  { id: 'streets-v12', label: 'Streets' },
  { id: 'satellite-streets-v12', label: 'Satellite' },
  { id: 'outdoors-v12', label: 'Outdoors' },
  { id: 'light-v11', label: 'Light' },
  { id: 'dark-v11', label: 'Dark' },
];

const STYLE_THEMES: Record<
  MapStyleId,
  {
    bgClass: string;
    grid: string;
    land: string;
    landHover: string;
    landStroke: string;
    kecBorder: string;
    roadStroke: string;
    roadMajor: string;
    focusFill: string;
    focusStroke: string;
    selectedFill: string;
    selectedStroke: string;
    syncFill: string;
    pendingFill: string;
    belumFill: string;
    geoLabel: string;
    kecLabel: string;
    labelText: string;
    labelHalo: string;
    routeCasing: string;
  }
> = {
  'streets-v12': {
    bgClass: 'bg-[#eef2f6]',
    grid: '#dde4ed',
    land: '#f8fafc',
    landHover: '#e0f2fe',
    landStroke: '#cbd5e1',
    kecBorder: '#64748b',
    roadStroke: '#94a3b8',
    roadMajor: '#64748b',
    focusFill: '#eff6ff',
    focusStroke: '#3b82f6',
    selectedFill: '#bfdbfe',
    selectedStroke: '#1d4ed8',
    syncFill: '#dbeafe',
    pendingFill: '#fef3c7',
    belumFill: '#e2e8f0',
    geoLabel: '#334155',
    kecLabel: '#1e293b',
    labelText: '#0f172a',
    labelHalo: '#ffffff',
    routeCasing: '#ffffff',
  },
  'satellite-streets-v12': {
    bgClass: 'bg-[#0f172a]',
    grid: '#1e293b',
    land: '#243b2c',
    landHover: '#2f523a',
    landStroke: '#3f5d4a',
    kecBorder: '#94a3b8',
    roadStroke: '#cbd5e1',
    roadMajor: '#f1f5f9',
    focusFill: '#2b4c39',
    focusStroke: '#6ee7b7',
    selectedFill: '#1e40af',
    selectedStroke: '#93c5fd',
    syncFill: '#1e3a5f',
    pendingFill: '#4d3a16',
    belumFill: '#334155',
    geoLabel: '#e2e8f0',
    kecLabel: '#f8fafc',
    labelText: '#f8fafc',
    labelHalo: '#0f172a',
    routeCasing: '#0f172a',
  },
  'outdoors-v12': {
    bgClass: 'bg-[#ecfdf5]',
    grid: '#d1fae5',
    land: '#f7fee7',
    landHover: '#d9f99d',
    landStroke: '#a3e635',
    kecBorder: '#4d7c0f',
    roadStroke: '#78716c',
    roadMajor: '#57534e',
    focusFill: '#dcfce7',
    focusStroke: '#16a34a',
    selectedFill: '#bbf7d0',
    selectedStroke: '#15803d',
    syncFill: '#dbeafe',
    pendingFill: '#fef3c7',
    belumFill: '#e2e8f0',
    geoLabel: '#365314',
    kecLabel: '#1a2e05',
    labelText: '#0f172a',
    labelHalo: '#ffffff',
    routeCasing: '#ffffff',
  },
  'light-v11': {
    bgClass: 'bg-[#f8fafc]',
    grid: '#e2e8f0',
    land: '#ffffff',
    landHover: '#f1f5f9',
    landStroke: '#cbd5e1',
    kecBorder: '#64748b',
    roadStroke: '#cbd5e1',
    roadMajor: '#94a3b8',
    focusFill: '#f1f5f9',
    focusStroke: '#64748b',
    selectedFill: '#dbeafe',
    selectedStroke: '#2563eb',
    syncFill: '#eff6ff',
    pendingFill: '#fffbeb',
    belumFill: '#f1f5f9',
    geoLabel: '#475569',
    kecLabel: '#334155',
    labelText: '#0f172a',
    labelHalo: '#ffffff',
    routeCasing: '#ffffff',
  },
  'dark-v11': {
    bgClass: 'bg-[#0b1120]',
    grid: '#1e293b',
    land: '#1e293b',
    landHover: '#334155',
    landStroke: '#334155',
    kecBorder: '#64748b',
    roadStroke: '#64748b',
    roadMajor: '#94a3b8',
    focusFill: '#273549',
    focusStroke: '#60a5fa',
    selectedFill: '#1d4ed8',
    selectedStroke: '#93c5fd',
    syncFill: '#172554',
    pendingFill: '#451a03',
    belumFill: '#334155',
    geoLabel: '#cbd5e1',
    kecLabel: '#e2e8f0',
    labelText: '#f8fafc',
    labelHalo: '#0b1120',
    routeCasing: '#0b1120',
  },
};

const DASH_VARIANTS: Array<[number, number]> = [
  [6, 4],
  [3.5, 3.5],
  [9, 4],
  [5, 3],
];

interface ProjectionParams {
  bbox: GeoBBox;
  cosLat: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

function createProjection(bbox: GeoBBox): ProjectionParams {
  const midLat = (bbox.minLat + bbox.maxLat) / 2;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max(0.001, (bbox.maxLng - bbox.minLng) * cosLat);
  const spanY = Math.max(0.001, bbox.maxLat - bbox.minLat);
  const padX = 52;
  const padY = 38;
  const availW = 1000 - padX * 2;
  const availH = 540 - padY * 2;
  const scale = Math.min(availW / spanX, availH / spanY);
  const drawW = spanX * scale;
  const drawH = spanY * scale;
  const offsetX = (1000 - drawW) / 2;
  const offsetY = (540 - drawH) / 2;
  return { bbox, cosLat, scale, offsetX, offsetY };
}

function projectCoord(lat: number, lng: number, p: ProjectionParams): Point2D {
  const x = p.offsetX + (lng - p.bbox.minLng) * p.cosLat * p.scale;
  const y = p.offsetY + (p.bbox.maxLat - lat) * p.scale;
  return { x, y };
}

function unprojectCoord(x: number, y: number, p: ProjectionParams) {
  const lng = p.bbox.minLng + (x - p.offsetX) / (p.cosLat * p.scale);
  const lat = p.bbox.maxLat - (y - p.offsetY) / p.scale;
  return { lat, lng };
}

interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxesOverlap(a: LabelBox, b: LabelBox, pad = 3): boolean {
  return !(
    a.x2 + pad < b.x1 ||
    a.x1 - pad > b.x2 ||
    a.y2 + pad < b.y1 ||
    a.y1 - pad > b.y2
  );
}

/**
 * Spreads markers whose screen-space distance is below `minSepPx` into a tidy deterministic ring
 * around their shared anchor so adjacent vehicles/villages remain individually clickable.
 */
function dispersePoints<T extends { id: string | number; x: number; y: number }>(
  items: T[],
  zoom: number,
  minSepPx = 19,
  radiusPx = 14
): Map<string | number, { dx: number; dy: number; dispersed: boolean }> {
  const result = new Map<string | number, { dx: number; dy: number; dispersed: boolean }>();
  const visited = new Set<number>();
  const thresholdSvg = minSepPx / zoom;
  const radiusSvg = radiusPx / zoom;

  for (let i = 0; i < items.length; i++) {
    if (visited.has(i)) continue;
    const cluster = [i];
    visited.add(i);
    for (let j = i + 1; j < items.length; j++) {
      if (visited.has(j)) continue;
      if (Math.hypot(items[i].x - items[j].x, items[i].y - items[j].y) < thresholdSvg) {
        cluster.push(j);
        visited.add(j);
      }
    }
    if (cluster.length === 1) {
      result.set(items[i].id, { dx: 0, dy: 0, dispersed: false });
    } else {
      const r = radiusSvg * (cluster.length > 4 ? 1.25 : 1);
      cluster.forEach((idx, k) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * k) / cluster.length;
        result.set(items[idx].id, {
          dx: Math.cos(angle) * r,
          dy: Math.sin(angle) * r,
          dispersed: true,
        });
      });
    }
  }
  return result;
}

export const BanjarnegaraMap: React.FC<BanjarnegaraMapProps> = ({
  desaList,
  focusedKecamatan,
  selectedDesaId,
  onSelectDesa,
  onSelectKecamatan,
  heightClass = 'h-[460px]',
  pickerMode = false,
  pickedCoords = null,
  onPickCoords,
  shipments = [],
  selectedShipmentId = null,
  onSelectShipment,
  showActivationPins = true,
  showShipmentRoutes,
  focusedGeoDesaObjectId = null,
  onGeoDataLoaded,
  onAddDesaFromGeo,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const { isDark } = useTheme();
  const [mapStyle, setMapStyle] = useState<MapStyleId>(() => (isDark ? 'dark-v11' : 'streets-v12'));
  const manualStyleRef = useRef(false);

  useEffect(() => {
    if (!manualStyleRef.current) {
      setMapStyle(isDark ? 'dark-v11' : 'streets-v12');
    } else {
      setMapStyle((curr) => {
        if (isDark && (curr === 'streets-v12' || curr === 'light-v11')) return 'dark-v11';
        if (!isDark && curr === 'dark-v11') return 'streets-v12';
        return curr;
      });
    }
  }, [isDark]);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const didDragRef = useRef(false);

  const [geoCollection, setGeoCollection] = useState<GeoBanjarnegaraCollection | null>(null);
  const [geoLoading, setGeoLoading] = useState<boolean>(true);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [showRoadLayer, setShowRoadLayer] = useState<boolean>(true);
  const [roadFeatures, setRoadFeatures] = useState<GeoRoadFeature[]>([]);
  const [roadsLoading, setRoadsLoading] = useState<boolean>(false);

  const [internalKecFilter, setInternalKecFilter] = useState<string | null>(null);
  const [filterRoutesByKec, setFilterRoutesByKec] = useState<boolean>(true);

  const [routeCacheMap, setRouteCacheMap] = useState<Record<string, ComputedRoadRoute>>({});
  const [routingBusyCount, setRoutingBusyCount] = useState<number>(0);

  const [hoveredGeo, setHoveredGeo] = useState<GeoDesaFeature | null>(null);
  const [hoveredDesaId, setHoveredDesaId] = useState<number | null>(null);
  const [hoveredShipmentId, setHoveredShipmentId] = useState<number | null>(null);
  const [selectedGeoFeature, setSelectedGeoFeature] = useState<GeoDesaFeature | null>(null);

  const effectiveFocusedKec = onSelectKecamatan ? focusedKecamatan : (focusedKecamatan ?? internalKecFilter);
  const focusedKecNorm = effectiveFocusedKec ? normalizeKecamatanKey(effectiveFocusedKec) : null;

  const setKecFocus = useCallback(
    (kec: string | null) => {
      if (onSelectKecamatan) {
        onSelectKecamatan(kec);
      } else {
        setInternalKecFilter(kec);
      }
    },
    [onSelectKecamatan]
  );

  const routesEnabled = showShipmentRoutes ?? shipments.length > 0;
  const onGeoLoadedRef = useRef(onGeoDataLoaded);
  onGeoLoadedRef.current = onGeoDataLoaded;

  // Load per-kecamatan GeoJSON boundaries from exposedland GitHub raw repository (with local fallback)
  useEffect(() => {
    let active = true;
    setGeoLoading(true);
    loadBanjarnegaraGeoJson()
      .then((collection) => {
        if (!active) return;
        setGeoCollection(collection);
        setGeoError(null);
        setGeoLoading(false);
        onGeoLoadedRef.current?.(collection);
      })
      .catch((err) => {
        if (!active) return;
        setGeoError(err instanceof Error ? err.message : 'Gagal memuat peta GeoJSON');
        setGeoLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load road network GeoJSON (transportasi.geojson) for focused kecamatan, active shipment kecamatan, & hub
  const targetRoadKecKey = useMemo(() => {
    if (!showRoadLayer) return '';
    const set = new Set<string>(['banjarnegara']);
    if (effectiveFocusedKec) {
      const m = getKecamatanMeta(effectiveFocusedKec);
      if (m) set.add(m.slug);
    }
    if (routesEnabled) {
      for (const s of shipments) {
        const m = getKecamatanMeta(s.kecamatan);
        if (m) set.add(m.slug);
      }
    }
    return Array.from(set).sort().join(',');
  }, [showRoadLayer, effectiveFocusedKec, routesEnabled, shipments]);

  useEffect(() => {
    if (!showRoadLayer || !targetRoadKecKey) {
      setRoadFeatures([]);
      return;
    }
    let active = true;
    const slugs = targetRoadKecKey.split(',').filter(Boolean);
    setRoadsLoading(true);
    loadKecamatanRoads(slugs)
      .then((roads) => {
        if (!active) return;
        setRoadFeatures(roads);
        setRoadsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setRoadsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showRoadLayer, targetRoadKecKey]);

  const proj = useMemo(
    () => createProjection(geoCollection?.bbox ?? BANJARNEGARA_GEO_BBOX),
    [geoCollection]
  );

  // Safe viewport fitter that leaves comfortable margin away from zoom buttons (left) & info card (bottom-right)
  const fitSvgBox = useCallback(
    (
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
      options?: { minZoom?: number; maxZoom?: number; reserveBottomRight?: boolean }
    ) => {
      const padLeft = 78;
      const padRight = options?.reserveBottomRight ? 185 : 54;
      const padTop = 48;
      const padBottom = options?.reserveBottomRight ? 110 : 48;
      const availW = Math.max(220, 1000 - padLeft - padRight);
      const availH = Math.max(160, 540 - padTop - padBottom);
      const boxW = Math.max(18, maxX - minX);
      const boxH = Math.max(18, maxY - minY);
      const minZ = options?.minZoom ?? 1.05;
      const maxZ = options?.maxZoom ?? 4.6;
      const targetZoom = Math.min(maxZ, Math.max(minZ, Math.min(availW / boxW, availH / boxH)));
      const boxCx = (minX + maxX) / 2;
      const boxCy = (minY + maxY) / 2;
      const targetScreenCx = padLeft + availW / 2;
      const targetScreenCy = padTop + availH / 2;
      setZoom(Number(targetZoom.toFixed(2)));
      setPan({
        x: targetScreenCx - 500 + (500 - boxCx) * targetZoom,
        y: targetScreenCy - 270 + (270 - boxCy) * targetZoom,
      });
    },
    []
  );

  // Build quick lookup from normalized village/kecamatan key to registered DesaItem
  const desaByCompositeKey = useMemo(() => {
    const composite = new Map<string, DesaItem>();
    const byNameOnly = new Map<string, DesaItem>();
    desaList.forEach((d) => {
      const dk = normalizeDesaKey(d.nama_desa);
      const kk = normalizeKecamatanKey(d.kecamatan);
      composite.set(`${dk}|${kk}`, d);
      if (!byNameOnly.has(dk)) {
        byNameOnly.set(dk, d);
      }
    });
    return { composite, byNameOnly };
  }, [desaList]);

  const findMatchedDesa = useCallback(
    (feat: GeoDesaFeature): DesaItem | null => {
      return (
        desaByCompositeKey.composite.get(`${feat.normDesa}|${feat.normKec}`) ??
        desaByCompositeKey.byNameOnly.get(feat.normDesa) ??
        null
      );
    },
    [desaByCompositeKey]
  );

  const renderedGeoPolygons = useMemo(() => {
    if (!geoCollection) return [];
    return geoCollection.features.map((feat) => {
      const pathParts: string[] = [];
      for (const ring of feat.rings) {
        if (ring.length === 0) continue;
        const cmd: string[] = [];
        for (let i = 0; i < ring.length; i++) {
          const [lng, lat] = ring[i];
          const pt = projectCoord(lat, lng, proj);
          cmd.push(`${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
        }
        cmd.push('Z');
        pathParts.push(cmd.join(''));
      }
      const centroidPt = projectCoord(feat.centroid.lat, feat.centroid.lng, proj);
      return {
        feature: feat,
        pathD: pathParts.join(' '),
        cx: centroidPt.x,
        cy: centroidPt.y,
      };
    });
  }, [geoCollection, proj]);

  const renderedRoads = useMemo(() => {
    if (!showRoadLayer || roadFeatures.length === 0) return [];
    return roadFeatures.map((road) => {
      const parts: string[] = [];
      for (const line of road.lines) {
        if (line.length < 2) continue;
        const pts = line.map(([lng, lat]) => projectCoord(lat, lng, proj));
        parts.push(pointsToSvgPath(pts));
      }
      const isMajor = /arteri|kolektor|provinsi|nasional|kabupaten/i.test(road.roadClass);
      return {
        id: road.id,
        normKec: road.normKec,
        pathD: parts.join(' '),
        isMajor,
      };
    });
  }, [showRoadLayer, roadFeatures, proj]);

  // Clear selected unregistered geo feature if an external DesaItem gets selected
  useEffect(() => {
    if (selectedDesaId != null) {
      setSelectedGeoFeature(null);
    }
  }, [selectedDesaId]);

  // Fetch road-following geometries (OSRM with automatic arterial corridor fallback)
  const routeRequestSignature = useMemo(() => {
    if (!routesEnabled) return '';
    const keys: string[] = [];
    for (const s of shipments) {
      const dest = desaList.find((d) => d.id === s.desaId);
      if (!dest) continue;
      keys.push(`${s.desaId}:${dest.latitude.toFixed(4)},${dest.longitude.toFixed(4)}:${s.kecamatan}`);
    }
    return Array.from(new Set(keys)).sort().join('|');
  }, [routesEnabled, shipments, desaList]);

  useEffect(() => {
    if (!routesEnabled || !routeRequestSignature) return;
    let active = true;
    const tasks: Array<{ key: string; dest: LatLng; kec: string }> = [];
    const seen = new Set<string>();
    for (const s of shipments) {
      const destItem = desaList.find((d) => d.id === s.desaId);
      if (!destItem) continue;
      const dest: LatLng = [destItem.latitude, destItem.longitude];
      const key = buildRouteKey(HUB_LATLNG, dest);
      if (seen.has(key) || routeCacheMap[key]) continue;
      seen.add(key);
      const cached = getCachedRoadRoute(HUB_LATLNG, dest);
      if (cached) {
        setRouteCacheMap((prev) => (prev[key] ? prev : { ...prev, [key]: cached }));
      } else {
        tasks.push({ key, dest, kec: destItem.kecamatan || s.kecamatan });
      }
    }
    if (tasks.length === 0) return;

    setRoutingBusyCount((c) => c + tasks.length);
    tasks.forEach(({ key, dest, kec }) => {
      void fetchRoadRoute(HUB_LATLNG, dest, kec).then((computed) => {
        if (!active) return;
        setRouteCacheMap((prev) => {
          if (prev[key]?.source === 'osrm' && computed.source !== 'osrm') return prev;
          return { ...prev, [key]: computed };
        });
        setRoutingBusyCount((c) => Math.max(0, c - 1));
      });
    });

    return () => {
      active = false;
    };
  }, [routesEnabled, routeRequestSignature]);

  const hubPt = useMemo(
    () => projectCoord(HUB_GUDANG_BANJARNEGARA.lat, HUB_GUDANG_BANJARNEGARA.lng, proj),
    [proj]
  );

  // Kecamatan summary of all shipments for footer legend chips
  const shipmentKecGroups = useMemo(() => {
    const map = new Map<string, { label: string; norm: string; color: string; count: number }>();
    for (const s of shipments) {
      const dest = desaList.find((d) => d.id === s.desaId);
      if (!dest) continue;
      const label = getKecamatanMeta(s.kecamatan || dest.kecamatan)?.label ?? (s.kecamatan || dest.kecamatan);
      const norm = normalizeKecamatanKey(label);
      const existing = map.get(norm);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(norm, { label, norm, color: getKecamatanColor(label), count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'id'));
  }, [shipments, desaList]);

  // Visible shipments respecting optional kecamatan filter
  const visibleShipments = useMemo(() => {
    if (!routesEnabled) return [];
    if (!focusedKecNorm || !filterRoutesByKec) return shipments;
    const filtered = shipments.filter((s) => {
      if (selectedShipmentId === s.orderId) return true;
      const dest = desaList.find((d) => d.id === s.desaId);
      const norm = normalizeKecamatanKey(dest?.kecamatan || s.kecamatan);
      return norm === focusedKecNorm;
    });
    return filtered;
  }, [routesEnabled, shipments, focusedKecNorm, filterRoutesByKec, selectedShipmentId, desaList]);

  // Compute road-following polylines with deterministic lateral lane separation per shared corridor
  const resolvedRoutes = useMemo(() => {
    if (!routesEnabled || visibleShipments.length === 0) return [];

    const baseItems = visibleShipments
      .map((s) => {
        const dest = desaList.find((d) => d.id === s.desaId);
        if (!dest) return null;
        const destLatLng: LatLng = [dest.latitude, dest.longitude];
        const kecLabel = dest.kecamatan || s.kecamatan;
        const kecMeta = getKecamatanMeta(kecLabel);
        const normKec = normalizeKecamatanKey(kecLabel);
        const key = buildRouteKey(HUB_LATLNG, destLatLng);
        const road =
          routeCacheMap[key] ??
          getCachedRoadRoute(HUB_LATLNG, destLatLng) ??
          buildCorridorFallbackRoute(HUB_LATLNG, destLatLng, kecLabel);
        const rawPts = road.coordinates.map(([lat, lng]) => projectCoord(lat, lng, proj));
        const destPt = projectCoord(dest.latitude, dest.longitude, proj);
        return {
          shipment: s,
          dest,
          destPt,
          kecLabel: kecMeta?.label ?? kecLabel,
          normKec,
          corridor: kecMeta?.corridor ?? 'center',
          color: getKecamatanColor(kecLabel),
          road,
          rawPts,
          isDone: s.stage === 'sampai',
          isMoving: s.stage === 'kirim',
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    // Group by road corridor so multiple vehicles heading down the same trunk highway fan into clean parallel lanes
    const corridorBuckets = new Map<string, typeof baseItems>();
    for (const item of baseItems) {
      const bucket = corridorBuckets.get(item.corridor) ?? [];
      bucket.push(item);
      corridorBuckets.set(item.corridor, bucket);
    }

    const laneSpacingSvg = 5.2 / Math.sqrt(zoom);
    const laneOffsetByOrderId = new Map<number, number>();
    const dashIndexByOrderId = new Map<number, number>();

    corridorBuckets.forEach((bucket) => {
      bucket.sort(
        (a, b) =>
          a.normKec.localeCompare(b.normKec) ||
          a.dest.latitude - b.dest.latitude ||
          a.shipment.orderId - b.shipment.orderId
      );
      const mid = (bucket.length - 1) / 2;
      bucket.forEach((item, idx) => {
        laneOffsetByOrderId.set(item.shipment.orderId, (idx - mid) * laneSpacingSvg);
        dashIndexByOrderId.set(item.shipment.orderId, idx % DASH_VARIANTS.length);
      });
    });

    const mapped = baseItems.map((item) => {
      const laneOffset = laneOffsetByOrderId.get(item.shipment.orderId) ?? 0;
      const shiftedPts = offsetPolyline(item.rawPts, laneOffset);
      const t = Math.max(0, Math.min(1, item.shipment.progressPct / 100));
      const sampled = samplePolylineAtProgress(shiftedPts, t);
      return {
        ...item,
        pts: shiftedPts,
        fullPath: pointsToSvgPath(shiftedPts),
        traveledPath: pointsToSvgPath(sampled.traveled),
        remainingPath: pointsToSvgPath(sampled.remaining),
        curX: sampled.point.x,
        curY: sampled.point.y,
        angleDeg: sampled.angleDeg,
        dashVariant: DASH_VARIANTS[dashIndexByOrderId.get(item.shipment.orderId) ?? 0],
      };
    });

    // Draw hovered & selected routes last so they always appear crisp on top
    return mapped.sort((a, b) => {
      const rank = (id: number) =>
        id === selectedShipmentId ? 2 : id === hoveredShipmentId ? 1 : 0;
      return rank(a.shipment.orderId) - rank(b.shipment.orderId);
    });
  }, [routesEnabled, visibleShipments, desaList, routeCacheMap, proj, zoom, selectedShipmentId, hoveredShipmentId]);

  // Fit viewport when a specific GeoJSON village is requested externally
  const prevFocusedGeoRef = useRef<number | null>(focusedGeoDesaObjectId);
  useEffect(() => {
    const prev = prevFocusedGeoRef.current;
    prevFocusedGeoRef.current = focusedGeoDesaObjectId;

    if (focusedGeoDesaObjectId == null) {
      if (prev != null && !effectiveFocusedKec && selectedShipmentId == null) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setSelectedGeoFeature(null);
      }
      return;
    }
    if (!geoCollection) return;
    const feat = geoCollection.features.find((f) => f.objectId === focusedGeoDesaObjectId);
    if (!feat) return;
    setSelectedGeoFeature(feat);
    const minPt = projectCoord(feat.bbox.maxLat, feat.bbox.minLng, proj);
    const maxPt = projectCoord(feat.bbox.minLat, feat.bbox.maxLng, proj);
    fitSvgBox(minPt.x, minPt.y, maxPt.x, maxPt.y, {
      minZoom: 2.2,
      maxZoom: 5.4,
      reserveBottomRight: !pickerMode,
    });
  }, [focusedGeoDesaObjectId, effectiveFocusedKec, selectedShipmentId, geoCollection, proj, fitSvgBox, pickerMode]);

  // Fit viewport smoothly around focused kecamatan boundaries
  const prevFocusedKecRef = useRef<string | null>(effectiveFocusedKec);
  useEffect(() => {
    const prev = prevFocusedKecRef.current;
    prevFocusedKecRef.current = effectiveFocusedKec;

    if (!effectiveFocusedKec) {
      if (prev != null && focusedGeoDesaObjectId == null && selectedShipmentId == null) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
      return;
    }
    if (selectedShipmentId != null) return;
    const normFocus = normalizeKecamatanKey(effectiveFocusedKec);
    const summary = geoCollection?.kecamatanBounds[normFocus];
    if (summary) {
      const minPt = projectCoord(summary.bbox.maxLat, summary.bbox.minLng, proj);
      const maxPt = projectCoord(summary.bbox.minLat, summary.bbox.maxLng, proj);
      fitSvgBox(minPt.x, minPt.y, maxPt.x, maxPt.y, {
        minZoom: 1.55,
        maxZoom: 4.1,
        reserveBottomRight: Boolean(selectedDesaId != null || selectedGeoFeature != null),
      });
      return;
    }

    const matching = desaList.filter((d) => normalizeKecamatanKey(d.kecamatan) === normFocus);
    if (matching.length === 0) return;
    const pts = matching.map((d) => projectCoord(d.latitude, d.longitude, proj));
    fitSvgBox(
      Math.min(...pts.map((p) => p.x)) - 25,
      Math.min(...pts.map((p) => p.y)) - 25,
      Math.max(...pts.map((p) => p.x)) + 25,
      Math.max(...pts.map((p) => p.y)) + 25,
      { minZoom: 1.6, maxZoom: 3.4 }
    );
  }, [effectiveFocusedKec, desaList, geoCollection, proj, fitSvgBox, focusedGeoDesaObjectId, selectedShipmentId, selectedDesaId, selectedGeoFeature]);

  // Fit viewport cleanly around selected shipment route so hub, path, and courier are all clearly visible
  const lastFittedShipRef = useRef<number | null>(null);
  useEffect(() => {
    if (selectedShipmentId == null) {
      lastFittedShipRef.current = null;
      return;
    }
    if (lastFittedShipRef.current === selectedShipmentId) return;
    const target = resolvedRoutes.find((r) => r.shipment.orderId === selectedShipmentId);
    if (!target || target.pts.length === 0) return;
    lastFittedShipRef.current = selectedShipmentId;
    const xs = target.pts.map((p) => p.x);
    const ys = target.pts.map((p) => p.y);
    fitSvgBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), {
      minZoom: 1.2,
      maxZoom: 3.8,
      reserveBottomRight: !pickerMode,
    });
  }, [selectedShipmentId, resolvedRoutes, fitSvgBox, pickerMode]);

  // Mouse wheel zoom centered on stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoom((prev) => {
        const next = Math.max(0.85, Math.min(6, Number((prev + delta).toFixed(2))));
        if (next === prev) return prev;
        const ratio = next / prev;
        setPan((p) => ({ x: p.x * ratio, y: p.y * ratio }));
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const resetView = () => {
    lastFittedShipRef.current = null;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedGeoFeature(null);
    setKecFocus(null);
    onSelectDesa(null);
    onSelectShipment?.(null);
  };

  const selectedDesa = useMemo(
    () => desaList.find((d) => d.id === selectedDesaId) ?? null,
    [desaList, selectedDesaId]
  );

  const selectedRoute = useMemo(
    () => resolvedRoutes.find((r) => r.shipment.orderId === selectedShipmentId) ?? null,
    [resolvedRoutes, selectedShipmentId]
  );

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.orderId === selectedShipmentId) ?? null,
    [shipments, selectedShipmentId]
  );

  const hoveredRoute = useMemo(
    () => resolvedRoutes.find((r) => r.shipment.orderId === hoveredShipmentId) ?? null,
    [resolvedRoutes, hoveredShipmentId]
  );

  const hoveredDesa = useMemo(
    () => desaList.find((d) => d.id === hoveredDesaId) ?? null,
    [desaList, hoveredDesaId]
  );

  // Compute radial dispersion offsets for clustered desa markers & vehicle markers
  const projectedDesaPins = useMemo(() => {
    if (!showActivationPins) return [];
    const raw = desaList.map((desa) => {
      const pt = projectCoord(desa.latitude, desa.longitude, proj);
      return { id: desa.id, desa, x: pt.x, y: pt.y };
    });
    const offsets = dispersePoints(raw, zoom, 16, 12);
    return raw.map((item) => {
      const off = offsets.get(item.id) ?? { dx: 0, dy: 0, dispersed: false };
      return {
        ...item,
        renderX: item.x + off.dx,
        renderY: item.y + off.dy,
        dispersed: off.dispersed,
      };
    });
  }, [showActivationPins, desaList, proj, zoom]);

  const dispersedVehicles = useMemo(() => {
    if (!routesEnabled || resolvedRoutes.length === 0) return [];
    const raw = resolvedRoutes.map((r) => ({
      id: r.shipment.orderId,
      route: r,
      x: r.curX,
      y: r.curY,
    }));
    const offsets = dispersePoints(raw, zoom, 22, 16);
    return raw.map((item) => {
      const off = offsets.get(item.id) ?? { dx: 0, dy: 0, dispersed: false };
      return {
        ...item,
        renderX: item.x + off.dx,
        renderY: item.y + off.dy,
        dispersed: off.dispersed,
      };
    });
  }, [routesEnabled, resolvedRoutes, zoom]);

  // Greedy screen-space collision culling across kecamatan labels, desa labels, and vehicle badges
  const visibleLabels = useMemo(() => {
    const placed: LabelBox[] = [];
    const toScreen = (sx: number, sy: number) => ({
      x: 500 + pan.x + (sx - 500) * zoom,
      y: 270 + pan.y + (sy - 270) * zoom,
    });
    const tryPlace = (
      sx: number,
      sy: number,
      text: string,
      fontPx: number,
      offsetYScreen: number,
      force = false
    ): boolean => {
      const center = toScreen(sx, sy);
      const w = Math.max(26, text.length * fontPx * 0.56);
      const h = fontPx + 4;
      const box: LabelBox = {
        x1: center.x - w / 2,
        x2: center.x + w / 2,
        y1: center.y + offsetYScreen - h / 2,
        y2: center.y + offsetYScreen + h / 2,
      };
      if (!force && placed.some((b) => boxesOverlap(b, box, 4))) {
        return false;
      }
      placed.push(box);
      return true;
    };

    const showVehicle = new Set<number>();
    const showDesa = new Set<number>();
    const showKec = new Set<string>();
    const showGeo = new Set<number>();

    // Priority 1: Selected & hovered vehicle labels
    for (const v of dispersedVehicles) {
      const id = v.route.shipment.orderId;
      if (id === selectedShipmentId || id === hoveredShipmentId) {
        const text = `${v.route.shipment.shipmentResi || v.route.shipment.orderCode} (${v.route.shipment.progressPct}%)`;
        tryPlace(v.renderX, v.renderY, text, 10.5, -16, true);
        showVehicle.add(id);
      }
    }

    // Priority 2: Selected & hovered registered desa
    for (const pin of projectedDesaPins) {
      if (pin.desa.id === selectedDesaId || pin.desa.id === hoveredDesaId) {
        const text = pin.desa.nama_desa.replace(/^(Desa|Kel\.?)\s*/i, '');
        tryPlace(pin.renderX, pin.renderY, text, 10, -13, true);
        showDesa.add(pin.desa.id);
      }
    }

    // Priority 3: Hub label when routes active
    let showHubLabel = false;
    if (routesEnabled) {
      showHubLabel = tryPlace(hubPt.x, hubPt.y, 'Gudang Pusat', 9.5, 17, zoom >= 1.1);
    }

    // Priority 4: Remaining active vehicle badges (when zoomed slightly or few routes)
    if (zoom >= 1.1 || dispersedVehicles.length <= 3) {
      for (const v of dispersedVehicles) {
        const id = v.route.shipment.orderId;
        if (showVehicle.has(id)) continue;
        const text = `${v.route.shipment.shipmentResi || v.route.shipment.orderCode} (${v.route.shipment.progressPct}%)`;
        if (tryPlace(v.renderX, v.renderY, text, 9.5, -15, false)) {
          showVehicle.add(id);
        }
      }
    }

    // Priority 5: Registered desa labels (focused kecamatan or zoomed in)
    for (const pin of projectedDesaPins) {
      if (showDesa.has(pin.desa.id)) continue;
      const isKecMatch =
        focusedKecNorm !== null && normalizeKecamatanKey(pin.desa.kecamatan) === focusedKecNorm;
      const isTarget = resolvedRoutes.some((r) => r.dest.id === pin.desa.id);
      if (!(isTarget && zoom >= 1.3) && !(isKecMatch && zoom >= 1.5) && zoom < 1.85) continue;
      const text = pin.desa.nama_desa.replace(/^(Desa|Kel\.?)\s*/i, '');
      if (tryPlace(pin.renderX, pin.renderY, text, 9.5, -12, false)) {
        showDesa.add(pin.desa.id);
      }
    }

    // Priority 6: Kecamatan reference labels at overview / medium zoom
    if (geoCollection && zoom < 2.15) {
      for (const kec of geoCollection.kecamatanList) {
        if (focusedKecNorm && kec.norm !== focusedKecNorm) continue;
        const pt = projectCoord(kec.centroid.lat, kec.centroid.lng, proj);
        if (tryPlace(pt.x, pt.y, kec.label, 9.5, 0, kec.norm === focusedKecNorm)) {
          showKec.add(kec.norm);
        }
      }
    }

    // Priority 7: Detailed GeoJSON village labels only at close zoom
    if (zoom >= 2.55) {
      for (const { feature, cx, cy } of renderedGeoPolygons) {
        if (focusedKecNorm && feature.normKec !== focusedKecNorm) continue;
        const text = feature.namaWilayah.replace(/^(Desa|Kel\.?)\s*/i, '');
        if (tryPlace(cx, cy, text, 8.5, 0, false)) {
          showGeo.add(feature.objectId);
        }
      }
    }

    return { showVehicle, showDesa, showKec, showGeo, showHubLabel };
  }, [
    dispersedVehicles,
    projectedDesaPins,
    renderedGeoPolygons,
    geoCollection,
    proj,
    hubPt,
    pan,
    zoom,
    routesEnabled,
    resolvedRoutes,
    focusedKecNorm,
    selectedShipmentId,
    hoveredShipmentId,
    selectedDesaId,
    hoveredDesaId,
  ]);

  const theme = STYLE_THEMES[mapStyle];
  const invZoomSqrt = 1 / Math.sqrt(zoom);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-marker="true"]')) return;
    setDragging(true);
    didDragRef.current = false;
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !dragStart.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    if (Math.hypot(dx, dy) > 4) {
      didDragRef.current = true;
    }
    setPan({ x: dragStart.current.panX + dx, y: dragStart.current.panY + dy });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pickerMode && dragStart.current) {
      const moved = Math.hypot(e.clientX - dragStart.current.x, e.clientY - dragStart.current.y);
      if (moved < 5 && onPickCoords && stageRef.current) {
        const rect = stageRef.current.getBoundingClientRect();
        const viewAspect = 1000 / 540;
        const boxAspect = rect.width / rect.height;
        let renderW = rect.width;
        let renderH = rect.height;
        let offsetX = 0;
        let offsetY = 0;
        if (boxAspect > viewAspect) {
          renderW = rect.height * viewAspect;
          offsetX = (rect.width - renderW) / 2;
        } else {
          renderH = rect.width / viewAspect;
          offsetY = (rect.height - renderH) / 2;
        }
        const relX = ((e.clientX - rect.left - offsetX) / renderW) * 1000;
        const relY = ((e.clientY - rect.top - offsetY) / renderH) * 540;
        const svgX = (relX - 500 - pan.x) / zoom + 500;
        const svgY = (relY - 270 - pan.y) / zoom + 270;
        const { lat, lng } = unprojectCoord(svgX, svgY, proj);
        onPickCoords(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
      }
    }
    setDragging(false);
    dragStart.current = null;
  };

  const handleGeoClick = (feat: GeoDesaFeature) => {
    if (pickerMode || didDragRef.current) return;
    const matched = findMatchedDesa(feat);
    if (matched) {
      setSelectedGeoFeature(null);
      setKecFocus(matched.kecamatan);
      onSelectDesa(matched);
      if (routesEnabled && onSelectShipment) {
        const matchShip = shipments.find((s) => s.desaId === matched.id);
        if (matchShip) {
          lastFittedShipRef.current = null;
          onSelectShipment(matchShip);
        }
      }
    } else {
      onSelectDesa(null);
      onSelectShipment?.(null);
      setSelectedGeoFeature(feat);
      setKecFocus(feat.kecamatanLabel);
    }
  };

  const handleSelectRouteFromMap = (shipment: MapShipmentRoute) => {
    if (didDragRef.current) return;
    lastFittedShipRef.current = null;
    onSelectShipment?.(shipment);
    const target = resolvedRoutes.find((r) => r.shipment.orderId === shipment.orderId);
    if (target && target.pts.length > 0) {
      const xs = target.pts.map((p) => p.x);
      const ys = target.pts.map((p) => p.y);
      fitSvgBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), {
        minZoom: 1.2,
        maxZoom: 3.8,
        reserveBottomRight: !pickerMode,
      });
    }
  };

  const hoveredMatchedDesa = hoveredGeo ? findMatchedDesa(hoveredGeo) : null;
  const hasOsrmRoute = resolvedRoutes.some((r) => r.road.source === 'osrm');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Map Style & Layer Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1 whitespace-nowrap">
          <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          Jenis Peta:
        </span>
        {STYLE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              manualStyleRef.current = true;
              setMapStyle(opt.id);
            }}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mapStyle === opt.id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-300'
            }`}
          >
            {opt.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowRoadLayer((v) => !v)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
            showRoadLayer
              ? 'bg-slate-800 dark:bg-blue-600 text-white border-slate-800 dark:border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="Tampilkan atau sembunyikan jaringan jalan GeoJSON per kecamatan"
        >
          <RouteIcon className="w-3 h-3" />
          {roadsLoading ? 'Memuat Jalan...' : 'Jalan'}
        </button>

        {routesEnabled && focusedKecNorm && (
          <button
            type="button"
            onClick={() => setFilterRoutesByKec((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              filterRoutesByKec
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Filter jalur kendaraan hanya untuk kecamatan yang dipilih"
          >
            <Filter className="w-3 h-3" />
            {filterRoutesByKec ? `Rute Kec. ${effectiveFocusedKec}` : 'Semua Rute'}
          </button>
        )}

        <span className="ml-auto text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {geoLoading
            ? 'Memuat GeoJSON per kecamatan...'
            : geoError
              ? 'Peta Skematik (Fallback)'
              : routesEnabled && routingBusyCount > 0
                ? 'Menghitung rute jalan...'
                : `${geoCollection?.kecamatanList.length ?? 0} Kec. · ${geoCollection?.features.length ?? 0} Desa${
                    routesEnabled ? (hasOsrmRoute ? ' · Rute Jalan OSRM' : ' · Koridor Jalan') : ''
                  }`}
        </span>
      </div>

      {/* Isolated relative SVG map container (z-[1] stays below fixed sidebar/navbar) */}
      <div
        ref={stageRef}
        id="map"
        className={`relative w-full ${heightClass} ${theme.bgClass} z-[1] isolate overflow-hidden select-none`}
      >
        <svg
          viewBox="0 0 1000 540"
          preserveAspectRatio="xMidYMid meet"
          className={`w-full h-full block ${pickerMode ? 'cursor-crosshair' : dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setDragging(false);
            dragStart.current = null;
            setHoveredGeo(null);
            setHoveredDesaId(null);
            setHoveredShipmentId(null);
          }}
        >
          <g transform={`translate(${500 + pan.x}, ${270 + pan.y}) scale(${zoom}) translate(-500, -270)`}>
            {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((gx) => (
              <line key={`gx-${gx}`} x1={gx} y1={0} x2={gx} y2={540} stroke={theme.grid} strokeWidth={invZoomSqrt} />
            ))}
            {[80, 160, 240, 320, 400, 480].map((gy) => (
              <line key={`gy-${gy}`} x1={0} y1={gy} x2={1000} y2={gy} stroke={theme.grid} strokeWidth={invZoomSqrt} />
            ))}

            {/* Layer 1: Poligon Batas Desa / Kecamatan dari GeoJSON per-kecamatan */}
            {renderedGeoPolygons.length > 0 ? (
              <g>
                {renderedGeoPolygons.map(({ feature, pathD }) => {
                  const matchedDesa = findMatchedDesa(feature);
                  const isHovered = hoveredGeo?.objectId === feature.objectId;
                  const isSelectedPolygon =
                    (matchedDesa && selectedDesa?.id === matchedDesa.id) ||
                    selectedGeoFeature?.objectId === feature.objectId;
                  const isFocusedKec = focusedKecNorm !== null && feature.normKec === focusedKecNorm;
                  const isDimmed = focusedKecNorm !== null && !isFocusedKec;
                  const kecColor = getKecamatanColor(feature.kecamatanLabel);

                  let fill = theme.land;
                  if (matchedDesa && showActivationPins) {
                    fill =
                      matchedDesa.opendata_sync === 'sinkron'
                        ? theme.syncFill
                        : matchedDesa.opendata_sync === 'pending'
                          ? theme.pendingFill
                          : theme.belumFill;
                  } else if (isFocusedKec) {
                    fill = theme.focusFill;
                  }

                  if (isHovered && !isSelectedPolygon) {
                    fill = theme.landHover;
                  }
                  if (isSelectedPolygon) {
                    fill = theme.selectedFill;
                  }

                  const stroke = isSelectedPolygon
                    ? theme.selectedStroke
                    : isFocusedKec
                      ? kecColor
                      : theme.landStroke;

                  const strokeW =
                    (isSelectedPolygon ? 1.8 : isFocusedKec ? 1.05 : isHovered ? 1.2 : 0.52) *
                    invZoomSqrt;

                  return (
                    <path
                      key={`geo-${feature.objectId}`}
                      d={pathD}
                      fill={fill}
                      fillRule="evenodd"
                      fillOpacity={isDimmed ? 0.34 : 0.94}
                      stroke={stroke}
                      strokeWidth={strokeW}
                      strokeLinejoin="round"
                      className={pickerMode ? 'cursor-crosshair' : 'cursor-pointer transition-opacity'}
                      onMouseEnter={() => setHoveredGeo(feature)}
                      onMouseLeave={() => {
                        setHoveredGeo((curr) => (curr?.objectId === feature.objectId ? null : curr));
                      }}
                      onClick={(ev) => {
                        if (pickerMode) return;
                        ev.stopPropagation();
                        handleGeoClick(feature);
                      }}
                    />
                  );
                })}
              </g>
            ) : (
              <path
                d="M 85 390 L 120 315 L 190 250 L 265 180 L 385 110 L 530 92 L 690 78 L 835 112 L 905 180 L 895 275 L 820 355 L 705 405 L 555 435 L 405 445 L 245 435 L 125 425 Z"
                fill={theme.land}
                stroke={theme.landStroke}
                strokeWidth={2}
              />
            )}

            {/* Layer 2: Jaringan Jalan Resmi Per Kecamatan (transportasi.geojson) */}
            {showRoadLayer && renderedRoads.length > 0 && (
              <g className="pointer-events-none">
                {renderedRoads.map((road) => {
                  const isFocused = !focusedKecNorm || road.normKec === focusedKecNorm;
                  return (
                    <path
                      key={road.id}
                      d={road.pathD}
                      fill="none"
                      stroke={road.isMajor ? theme.roadMajor : theme.roadStroke}
                      strokeWidth={(road.isMajor ? 1.15 : 0.65) * invZoomSqrt}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={isFocused ? (road.isMajor ? 0.6 : 0.38) : 0.14}
                    />
                  );
                })}
              </g>
            )}

            {/* Layer 3: Jalur Kendaraan Mengikuti Jalan (Dikelompokkan & Dipisah per Koridor/Kecamatan) */}
            {routesEnabled &&
              resolvedRoutes.map((route) => {
                const { shipment, fullPath, traveledPath, remainingPath, color, isDone, dashVariant } = route;
                const isSelectedRoute = selectedShipmentId === shipment.orderId;
                const isHoveredRoute = hoveredShipmentId === shipment.orderId;
                const hasActiveSelection = selectedShipmentId != null || hoveredShipmentId != null;
                const emphasized = isSelectedRoute || isHoveredRoute;
                const strokeColor = isDone && isSelectedRoute ? '#059669' : color;
                const baseOpacity = emphasized ? 1 : hasActiveSelection ? 0.24 : 0.88;
                const lineWidth = (isSelectedRoute ? 4.4 : isHoveredRoute ? 3.8 : 2.7) * invZoomSqrt;

                return (
                  <g
                    key={`route-${shipment.orderId}`}
                    data-marker="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredShipmentId(shipment.orderId)}
                    onMouseLeave={() =>
                      setHoveredShipmentId((curr) => (curr === shipment.orderId ? null : curr))
                    }
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleSelectRouteFromMap(shipment);
                    }}
                  >
                    {/* Wide invisible hit target for easy clicking */}
                    <path
                      d={fullPath}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12 * invZoomSqrt}
                    />
                    {/* Crisp halo casing separating overlapping routes */}
                    <path
                      d={fullPath}
                      fill="none"
                      stroke={theme.routeCasing}
                      strokeWidth={lineWidth + (emphasized ? 3.2 : 2) * invZoomSqrt}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={emphasized ? 0.96 : hasActiveSelection ? 0.2 : 0.82}
                    />
                    {/* Remaining road leg (dashed) */}
                    {remainingPath && (
                      <path
                        d={remainingPath}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={Math.max(1.8 * invZoomSqrt, lineWidth * 0.72)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={`${dashVariant[0] * invZoomSqrt} ${dashVariant[1] * invZoomSqrt}`}
                        opacity={baseOpacity * 0.62}
                      />
                    )}
                    {/* Traveled road leg (solid bold) */}
                    {traveledPath && (
                      <path
                        d={traveledPath}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={lineWidth}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={baseOpacity}
                      />
                    )}
                  </g>
                );
              })}

            {/* Layer 4: Pin Status Keaktifan Desa Terdaftar (dengan dispersi anti-tabrakan) */}
            {showActivationPins &&
              projectedDesaPins.map(({ desa, x, y, renderX, renderY, dispersed }) => {
                const isSelected = selectedDesa?.id === desa.id;
                const isHovered = hoveredDesaId === desa.id;
                const isRouteTarget = resolvedRoutes.some((r) => r.dest.id === desa.id);
                const isKecMatch =
                  focusedKecNorm !== null &&
                  normalizeKecamatanKey(desa.kecamatan) === focusedKecNorm;
                const fill =
                  desa.opendata_sync === 'sinkron'
                    ? '#2563eb'
                    : desa.opendata_sync === 'pending'
                      ? '#d97706'
                      : '#64748b';

                return (
                  <g key={`desa-${desa.id}`}>
                    {dispersed && (
                      <line
                        x1={x}
                        y1={y}
                        x2={renderX}
                        y2={renderY}
                        stroke={theme.kecBorder}
                        strokeWidth={0.9 * invZoomSqrt}
                        strokeDasharray={`${2 * invZoomSqrt} ${2 * invZoomSqrt}`}
                        opacity={0.7}
                        className="pointer-events-none"
                      />
                    )}
                    <g
                      data-marker="true"
                      transform={`translate(${renderX}, ${renderY})`}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredDesaId(desa.id)}
                      onMouseLeave={() =>
                        setHoveredDesaId((curr) => (curr === desa.id ? null : curr))
                      }
                      onClick={(ev) => {
                        if (pickerMode || didDragRef.current) return;
                        ev.stopPropagation();
                        setSelectedGeoFeature(null);
                        setKecFocus(desa.kecamatan);
                        onSelectDesa(desa);
                        if (routesEnabled && onSelectShipment) {
                          const matchShip = shipments.find((s) => s.desaId === desa.id);
                          if (matchShip) {
                            handleSelectRouteFromMap(matchShip);
                          }
                        }
                      }}
                    >
                      {(isSelected || isHovered || isRouteTarget) && (
                        <circle
                          r={(isSelected ? 13 : 10.5) * invZoomSqrt}
                          fill={fill}
                          opacity={isKecMatch || isSelected ? 0.26 : 0.18}
                        />
                      )}
                      <circle
                        r={(isSelected ? 7.2 : isHovered ? 6.4 : 5) * invZoomSqrt}
                        fill={fill}
                        stroke="#ffffff"
                        strokeWidth={1.7 * invZoomSqrt}
                      />
                    </g>
                  </g>
                );
              })}

            {/* Layer 5: Marker Gudang Hub SIMAD */}
            {routesEnabled && (
              <g data-marker="true" transform={`translate(${hubPt.x}, ${hubPt.y})`}>
                <circle r={13.5 * invZoomSqrt} fill="#312e81" opacity={0.2} />
                <rect
                  x={-6.8 * invZoomSqrt}
                  y={-6.8 * invZoomSqrt}
                  width={13.6 * invZoomSqrt}
                  height={13.6 * invZoomSqrt}
                  rx={3.5 * invZoomSqrt}
                  fill="#3730a3"
                  stroke="#ffffff"
                  strokeWidth={1.8 * invZoomSqrt}
                />
                <circle r={2.2 * invZoomSqrt} fill="#ffffff" />
              </g>
            )}

            {/* Layer 6: Marker Posisi Kendaraan / Kurir (dengan dispersi & arah laju) */}
            {routesEnabled &&
              dispersedVehicles.map(({ route, x, y, renderX, renderY, dispersed }) => {
                const { shipment, color, isDone, isMoving, angleDeg } = route;
                const isSelectedRoute = selectedShipmentId === shipment.orderId;
                const isHoveredRoute = hoveredShipmentId === shipment.orderId;
                const emphasized = isSelectedRoute || isHoveredRoute;
                const badgeFill = isDone ? '#059669' : color;
                const rOuter = (isSelectedRoute ? 8.8 : isHoveredRoute ? 7.8 : 6.6) * invZoomSqrt;

                return (
                  <g key={`courier-${shipment.orderId}`}>
                    {dispersed && (
                      <line
                        x1={x}
                        y1={y}
                        x2={renderX}
                        y2={renderY}
                        stroke={badgeFill}
                        strokeWidth={1.1 * invZoomSqrt}
                        opacity={0.78}
                        className="pointer-events-none"
                      />
                    )}
                    <g
                      data-marker="true"
                      transform={`translate(${renderX}, ${renderY})`}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredShipmentId(shipment.orderId)}
                      onMouseLeave={() =>
                        setHoveredShipmentId((curr) => (curr === shipment.orderId ? null : curr))
                      }
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleSelectRouteFromMap(shipment);
                      }}
                    >
                      {(emphasized || isMoving) && (
                        <circle
                          r={(emphasized ? 15.5 : 11.5) * invZoomSqrt}
                          fill={badgeFill}
                          opacity={emphasized ? 0.28 : 0.2}
                        />
                      )}
                      <circle
                        r={rOuter}
                        fill={badgeFill}
                        stroke="#ffffff"
                        strokeWidth={2 * invZoomSqrt}
                      />
                      {/* Directional chevron matching road travel heading */}
                      {isDone ? (
                        <circle r={2.5 * invZoomSqrt} fill="#ffffff" />
                      ) : (
                        <polygon
                          points={`${3.4 * invZoomSqrt},0 ${-2.4 * invZoomSqrt},${-2.5 * invZoomSqrt} ${-1.2 * invZoomSqrt},0 ${-2.4 * invZoomSqrt},${2.5 * invZoomSqrt}`}
                          fill="#ffffff"
                          transform={`rotate(${angleDeg.toFixed(1)})`}
                        />
                      )}
                    </g>
                  </g>
                );
              })}

            {/* Layer 7: Label Teks Anti-Tabrakan (halo stroke agar tajam di atas poligon & jalan) */}
            <g className="pointer-events-none">
              {/* Kecamatan labels at overview zoom */}
              {geoCollection &&
                geoCollection.kecamatanList.map((kec) => {
                  if (!visibleLabels.showKec.has(kec.norm)) return null;
                  const pt = projectCoord(kec.centroid.lat, kec.centroid.lng, proj);
                  return (
                    <text
                      key={`klabel-${kec.norm}`}
                      x={pt.x}
                      y={pt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={focusedKecNorm === kec.norm ? kec.color : theme.kecLabel}
                      stroke={theme.labelHalo}
                      strokeWidth={3.2 * invZoomSqrt}
                      paintOrder="stroke"
                      fontSize={(focusedKecNorm === kec.norm ? 10.5 : 8.5) * invZoomSqrt}
                      fontWeight="700"
                      opacity={focusedKecNorm === kec.norm ? 0.96 : 0.72}
                    >
                      {kec.label}
                    </text>
                  );
                })}

              {/* GeoJSON village labels at deep zoom */}
              {renderedGeoPolygons.map(({ feature, cx, cy }) => {
                if (!visibleLabels.showGeo.has(feature.objectId)) return null;
                return (
                  <text
                    key={`glabel-${feature.objectId}`}
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={theme.geoLabel}
                    stroke={theme.labelHalo}
                    strokeWidth={2.5 * invZoomSqrt}
                    paintOrder="stroke"
                    fontSize={8 * invZoomSqrt}
                    fontWeight="500"
                    opacity={0.88}
                  >
                    {feature.namaWilayah.replace(/^(Desa|Kel\.?)\s*/i, '')}
                  </text>
                );
              })}

              {/* Registered desa labels */}
              {projectedDesaPins.map(({ desa, renderX, renderY }) => {
                if (!visibleLabels.showDesa.has(desa.id)) return null;
                const isSelected = selectedDesaId === desa.id || hoveredDesaId === desa.id;
                return (
                  <text
                    key={`dlabel-${desa.id}`}
                    x={renderX}
                    y={renderY - 10.5 * invZoomSqrt}
                    textAnchor="middle"
                    fill={theme.labelText}
                    stroke={theme.labelHalo}
                    strokeWidth={3.4 * invZoomSqrt}
                    paintOrder="stroke"
                    fontSize={(isSelected ? 10.2 : 9.2) * invZoomSqrt}
                    fontWeight="700"
                  >
                    {desa.nama_desa.replace(/^(Desa|Kel\.?)\s*/i, '')}
                  </text>
                );
              })}

              {/* Gudang Hub label */}
              {routesEnabled && visibleLabels.showHubLabel && (
                <text
                  x={hubPt.x}
                  y={hubPt.y + 16.5 * invZoomSqrt}
                  textAnchor="middle"
                  fill={theme.labelText}
                  stroke={theme.labelHalo}
                  strokeWidth={3.4 * invZoomSqrt}
                  paintOrder="stroke"
                  fontSize={9.2 * invZoomSqrt}
                  fontWeight="700"
                >
                  Gudang Pusat
                </text>
              )}

              {/* Active vehicle resi badges */}
              {dispersedVehicles.map(({ route, renderX, renderY }) => {
                const { shipment, color } = route;
                if (!visibleLabels.showVehicle.has(shipment.orderId)) return null;
                const emphasized =
                  selectedShipmentId === shipment.orderId ||
                  hoveredShipmentId === shipment.orderId;
                return (
                  <text
                    key={`vlabel-${shipment.orderId}`}
                    x={renderX}
                    y={renderY - 13 * invZoomSqrt}
                    textAnchor="middle"
                    fill={emphasized ? color : theme.labelText}
                    stroke={theme.labelHalo}
                    strokeWidth={3.8 * invZoomSqrt}
                    paintOrder="stroke"
                    fontSize={(emphasized ? 10.4 : 9.2) * invZoomSqrt}
                    fontWeight="700"
                  >
                    {shipment.shipmentResi || shipment.orderCode} ({shipment.progressPct}%)
                  </text>
                );
              })}
            </g>

            {/* Coordinate picker pin */}
            {pickerMode && pickedCoords && (
              <g
                transform={`translate(${projectCoord(pickedCoords.lat, pickedCoords.lng, proj).x}, ${
                  projectCoord(pickedCoords.lat, pickedCoords.lng, proj).y
                })`}
                className="pointer-events-none"
              >
                <circle r={13 * invZoomSqrt} fill="#dc2626" opacity={0.24} />
                <circle
                  r={6.5 * invZoomSqrt}
                  fill="#dc2626"
                  stroke="#ffffff"
                  strokeWidth={2.2 * invZoomSqrt}
                />
              </g>
            )}
          </g>
        </svg>

        {/* Kontrol Zoom & Reset (selalu di pojok kiri atas, tidak tertutup popup) */}
        <div className="absolute top-3 left-3 z-20 flex flex-col gap-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-700 rounded-lg p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, Number((z + 0.45).toFixed(2))))}
            className="w-8 h-8 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perbesar peta"
            aria-label="Perbesar peta"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.45).toFixed(2))))}
            className="w-8 h-8 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Perkecil peta"
            aria-label="Perkecil peta"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="w-8 h-8 flex items-center justify-center rounded text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-t border-slate-100 dark:border-slate-800"
            title="Reset tampilan peta"
            aria-label="Reset tampilan peta"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tooltip Hover Terpadu di pojok kanan atas (tidak menimpa kontrol zoom atau kartu detail) */}
        {!pickerMode && (hoveredRoute || hoveredDesa || hoveredGeo) && (
          <div className="absolute top-3 right-3 z-20 pointer-events-none bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 shadow-sm max-w-[235px]">
            {hoveredRoute ? (
              <>
                <div className="flex items-center gap-1.5">
                  <svg width="8" height="8" className="shrink-0" aria-hidden="true">
                    <circle cx="4" cy="4" r="4" fill={hoveredRoute.color} />
                  </svg>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono truncate">
                    {hoveredRoute.shipment.shipmentResi || hoveredRoute.shipment.orderCode}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {hoveredRoute.shipment.namaDesa} · Kec. {hoveredRoute.kecLabel}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                  {STAGE_LABEL_SHORT[hoveredRoute.shipment.stage]} ({hoveredRoute.shipment.progressPct}%) · {hoveredRoute.road.distanceKm} km
                </div>
              </>
            ) : hoveredDesa ? (
              <>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{hoveredDesa.nama_desa}</div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  Kec. {hoveredDesa.kecamatan} · Kab. {hoveredDesa.kabupaten}
                </div>
                <div className="text-[10px] mt-0.5 font-medium text-blue-700 dark:text-blue-400">
                  Klik untuk fokus &amp; lihat detail desa
                </div>
              </>
            ) : (
              hoveredGeo && (
                <>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{hoveredGeo.namaWilayah}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    Kec. {hoveredGeo.kecamatanLabel} · Kab. {hoveredGeo.kabupaten}
                  </div>
                  <div className="text-[10px] mt-0.5 font-medium">
                    {hoveredMatchedDesa ? (
                      <span
                        className={
                          hoveredMatchedDesa.opendata_sync === 'sinkron'
                            ? 'text-blue-700 dark:text-blue-400'
                            : hoveredMatchedDesa.opendata_sync === 'pending'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        Terdaftar SIMAD ({hoveredMatchedDesa.opendata_sync === 'sinkron' ? 'Sinkron' : hoveredMatchedDesa.opendata_sync === 'pending' ? 'Menunggu' : 'Belum Aktif'})
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">Klik untuk fokus Kec. {hoveredGeo.kecamatanLabel}</span>
                    )}
                  </div>
                </>
              )
            )}
          </div>
        )}

        {/* Kartu detail terpilih di pojok kanan bawah (max-height aman agar tidak menyentuh tooltip atas) */}
        {selectedShipment && !pickerMode ? (
          <div className="absolute bottom-3 right-3 z-20 w-72 sm:w-80 max-w-[calc(100%-4rem)] max-h-[calc(100%-5.25rem)] overflow-y-auto bg-white/98 dark:bg-slate-900/98 backdrop-blur-xs border border-blue-200 dark:border-blue-800 rounded-xl shadow-md p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <svg width="9" height="9" className="shrink-0" aria-hidden="true">
                    <circle
                      cx="4.5"
                      cy="4.5"
                      r="4.5"
                      fill={selectedRoute?.color ?? getKecamatanColor(selectedShipment.kecamatan)}
                    />
                  </svg>
                  <Truck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate font-mono">
                    {selectedShipment.shipmentResi || selectedShipment.orderCode}
                  </h4>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Tujuan: <span className="font-semibold text-slate-700 dark:text-slate-200">{selectedShipment.namaDesa}</span> (Kec. {selectedRoute?.kecLabel ?? selectedShipment.kecamatan})
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectShipment?.(null)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1"
                aria-label="Tutup detail pengiriman"
              >
                ✕
              </button>
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                <span
                  className={
                    selectedShipment.stage === 'sampai'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : selectedShipment.stage === 'kirim'
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-indigo-700 dark:text-indigo-400'
                  }
                >
                  {STAGE_LABEL_SHORT[selectedShipment.stage]}
                </span>
                <span className="font-mono-tabular text-slate-700 dark:text-slate-200">{selectedShipment.progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    selectedShipment.stage === 'sampai'
                      ? 'bg-emerald-500'
                      : selectedShipment.stage === 'kirim'
                        ? 'bg-blue-600'
                        : 'bg-indigo-500'
                  }`}
                  style={{ width: `${selectedShipment.progressPct}%` }}
                />
              </div>
            </div>
            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {selectedRoute && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Jarak / Est. Tempuh</span>
                  <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                    {selectedRoute.road.distanceKm} km · ±{selectedRoute.road.durationMin} mnt
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Order</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{selectedShipment.orderCode}</span>
              </div>
              {selectedShipment.kurir && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Kurir / Armada</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{selectedShipment.kurir}</span>
                </div>
              )}
              {selectedShipment.currentLocation && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Posisi</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                    {selectedShipment.currentLocation}
                  </span>
                </div>
              )}
              {selectedShipment.estimasiTiba && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Estimasi Tiba</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400 truncate">{selectedShipment.estimasiTiba}</span>
                </div>
              )}
            </div>
          </div>
        ) : selectedDesa && !pickerMode && showActivationPins ? (
          <div className="absolute bottom-3 right-3 z-20 w-72 max-w-[calc(100%-4rem)] max-h-[calc(100%-5.25rem)] overflow-y-auto bg-white/98 dark:bg-slate-900/98 backdrop-blur-xs border border-slate-200 dark:border-slate-700 rounded-xl shadow-md p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{selectedDesa.nama_desa}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">Kec. {selectedDesa.kecamatan} · {selectedDesa.kabupaten}</p>
              </div>
              <button
                type="button"
                onClick={() => onSelectDesa(null)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1"
                aria-label="Tutup detail desa"
              >
                ✕
              </button>
            </div>
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Kepala Desa</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{selectedDesa.nama_kepala_desa}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Admin IT</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{selectedDesa.nama_admin_it}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Koordinat</span>
                <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                  {selectedDesa.latitude.toFixed(4)}, {selectedDesa.longitude.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 pt-1">
                <span className="text-slate-500 dark:text-slate-400">OpenData</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    selectedDesa.opendata_sync === 'sinkron'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : selectedDesa.opendata_sync === 'pending'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {selectedDesa.opendata_sync === 'sinkron' && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {selectedDesa.opendata_sync === 'pending' && <Clock className="w-3.5 h-3.5" />}
                  {selectedDesa.opendata_sync === 'belum' && <AlertCircle className="w-3.5 h-3.5" />}
                  {selectedDesa.opendata_sync === 'sinkron'
                    ? 'Tersinkron'
                    : selectedDesa.opendata_sync === 'pending'
                      ? 'Menunggu'
                      : 'Belum Aktif'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          selectedGeoFeature &&
          !pickerMode && (
            <div className="absolute bottom-3 right-3 z-20 w-72 max-w-[calc(100%-4rem)] max-h-[calc(100%-5.25rem)] overflow-y-auto bg-white/98 dark:bg-slate-900/98 backdrop-blur-xs border border-slate-200 dark:border-slate-700 rounded-xl shadow-md p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{selectedGeoFeature.namaWilayah}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Kec. {selectedGeoFeature.kecamatanLabel} · Kab. {selectedGeoFeature.kabupaten}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGeoFeature(null)}
                  className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1"
                  aria-label="Tutup detail wilayah"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Titik Tengah</span>
                  <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                    {selectedGeoFeature.centroid.lat.toFixed(4)}, {selectedGeoFeature.centroid.lng.toFixed(4)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Status Master SIMAD</span>
                  <span className="text-slate-700 dark:text-slate-200 font-medium">Belum Terdaftar</span>
                </div>
                <button
                  type="button"
                  onClick={() => setKecFocus(selectedGeoFeature.kecamatanLabel)}
                  className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Fokus Kec. {selectedGeoFeature.kecamatanLabel}
                </button>
                {onAddDesaFromGeo && (
                  <button
                    type="button"
                    onClick={() => onAddDesaFromGeo(selectedGeoFeature)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Daftarkan ke Master Desa
                  </button>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Filter & Legenda Warna Jalur per Kecamatan */}
      {routesEnabled && shipmentKecGroups.length > 0 && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-slate-500 dark:text-slate-400 mr-1">Jalur per Kecamatan:</span>
          <button
            type="button"
            onClick={() => {
              setKecFocus(null);
              setFilterRoutesByKec(true);
              onSelectShipment?.(null);
            }}
            className={`px-2 py-0.5 rounded-md border font-medium transition-colors ${
              !focusedKecNorm || !filterRoutesByKec
                ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            Semua ({shipments.length})
          </button>
          {shipmentKecGroups.map((g) => {
            const active = focusedKecNorm === g.norm && filterRoutesByKec;
            return (
              <button
                key={g.norm}
                type="button"
                onClick={() => {
                  if (active) {
                    setKecFocus(null);
                  } else {
                    setKecFocus(g.label);
                    setFilterRoutesByKec(true);
                    onSelectShipment?.(null);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-medium transition-colors ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-400 dark:border-blue-700 font-semibold'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <svg width="8" height="8" className="shrink-0" aria-hidden="true">
                  <circle cx="4" cy="4" r="4" fill={g.color} />
                </svg>
                <span>{g.label}</span>
                <span className="font-mono-tabular text-slate-400 dark:text-slate-500">({g.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Footer Legend */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          {showActivationPins && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Sinkron OpenData
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Menunggu Sinkron
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                Belum Terhubung
              </span>
            </>
          )}
          {routesEnabled && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <Warehouse className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" />
                Gudang Pusat
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Solid: Ditempuh · Putus: Sisa Jalur
              </span>
            </>
          )}
        </div>
        <span>
          {pickerMode
            ? 'Klik area peta GeoJSON untuk memilih titik koordinat kantor desa'
            : routesEnabled
              ? 'Klik jalur, kendaraan, atau poligon kecamatan untuk memfokuskan peta'
              : 'Klik poligon desa/kecamatan atau scroll untuk zoom'}
        </span>
      </div>
    </div>
  );
};
