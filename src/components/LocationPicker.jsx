'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Layers, Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import 'leaflet/dist/leaflet.css';

const WORLD_COUNTRIES = feature(worldAtlas, worldAtlas.objects.countries);

function buildGraticuleGeoJson() {
  const features = [];
  for (let lng = -150; lng <= 150; lng += 30) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [lng, -80],
          [lng, 80],
        ],
      },
    });
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [-180, lat],
          [180, lat],
        ],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

const GRATICULE_GEOJSON = buildGraticuleGeoJson();

function getGeometryCenter(geometry) {
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  const walk = (coords) => {
    if (typeof coords[0] === 'number') {
      const [lng, lat] = coords;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      return;
    }
    coords.forEach(walk);
  };

  if (geometry?.coordinates) {
    walk(geometry.coordinates);
    return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
  }
  return null;
}

/**
 * LocationPicker — Interactive world map modal with:
 * 1) Bundled offline GeoJSON world map (works with zero internet / zero API keys),
 * 2) Free, keyless OpenStreetMap live street tiles (Dark or Street view) layered on top,
 * 3) Place search (Nominatim + offline country fallback), GPS lock, and click/drag pin.
 */
export default function LocationPicker({ onLocationSelect, onClose, initialLocation = null }) {
  const initialLat = initialLocation?.lat ?? initialLocation?.latitude ?? null;
  const initialLng = initialLocation?.lng ?? initialLocation?.longitude ?? null;

  const [location, setLocation] = useState(
    initialLat != null && initialLng != null ? { lat: Number(initialLat), lng: Number(initialLng) } : null
  );
  const [latInput, setLatInput] = useState(initialLat != null ? Number(initialLat).toFixed(6) : '');
  const [lngInput, setLngInput] = useState(initialLng != null ? Number(initialLng).toFixed(6) : '');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [mapMode, setMapMode] = useState('dark'); // 'dark' | 'street' | 'offline'

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const leafletRef = useRef(null);
  const tileLayerRef = useRef(null);

  const updatePoint = (lat, lng, shouldPan = false, zoomLevel = null) => {
    const cleanLat = Number(lat);
    const cleanLng = Number(lng);
    if (Number.isNaN(cleanLat) || Number.isNaN(cleanLng)) return;

    setLocation({ lat: cleanLat, lng: cleanLng });
    setLatInput(cleanLat.toFixed(6));
    setLngInput(cleanLng.toFixed(6));

    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    if (!markerRef.current) {
      const icon = L.divIcon({
        className: 'agni-map-pin',
        html: `<div style="width:18px;height:18px;background:#DC2626;border:2px solid #FFFFFF;border-radius:9999px;box-shadow:0 0 0 4px rgba(220,38,38,0.35);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([cleanLat, cleanLng], { icon, draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        updatePoint(pos.lat, pos.lng, false);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([cleanLat, cleanLng]);
    }

    if (shouldPan) {
      map.setView([cleanLat, cleanLng], zoomLevel || Math.max(map.getZoom(), 14), { animate: true });
    }
  };

  useEffect(() => {
    let cancelled = false;

    const initMap = async () => {
      if (!mapContainerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !mapContainerRef.current) return;

      leafletRef.current = L;
      const hasInitial = initialLat != null && initialLng != null;
      const startCenter = hasInitial ? [Number(initialLat), Number(initialLng)] : [20.5937, 78.9629];
      const startZoom = hasInitial ? 15 : 3;

      const map = L.map(mapContainerRef.current, {
        center: startCenter,
        zoom: startZoom,
        minZoom: 2,
        maxZoom: 19,
        maxBounds: [
          [-85, -180],
          [85, 180],
        ],
        maxBoundsViscosity: 0.7,
        scrollWheelZoom: true,
        zoomControl: true,
      });

      // Bundled offline vector base layer placed in a custom pane BELOW tilePane (zIndex 200)
      const vectorPane = map.createPane('offlineVectorPane');
      vectorPane.style.zIndex = 150;

      L.geoJSON(GRATICULE_GEOJSON, {
        pane: 'offlineVectorPane',
        interactive: false,
        style: {
          color: '#1F1F24',
          weight: 0.8,
        },
      }).addTo(map);

      L.geoJSON(WORLD_COUNTRIES, {
        pane: 'offlineVectorPane',
        interactive: false,
        style: {
          fillColor: '#18181B',
          fillOpacity: 1,
          color: '#3F3F46',
          weight: 0.9,
        },
      }).addTo(map);

      // Free, keyless live OpenStreetMap tiles (optional overlay on top of offline vector world)
      const osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      });

      // Fallback cleanly to free keyless Esri World Street Map if OSM tile errors, otherwise offline vector remains visible
      osmLayer.on('tileerror', () => {
        if (!map._agniEsriFallback) {
          map._agniEsriFallback = true;
          const esri = L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            {
              attribution: '&copy; Esri & OpenStreetMap contributors',
              maxZoom: 18,
            }
          );
          if (tileLayerRef.current && map.hasLayer(tileLayerRef.current)) {
            map.removeLayer(tileLayerRef.current);
          }
          esri.addTo(map);
          tileLayerRef.current = esri;
        }
      });

      osmLayer.addTo(map);
      tileLayerRef.current = osmLayer;

      map.on('click', (e) => {
        updatePoint(e.latlng.lat, e.latlng.lng, false);
      });

      mapRef.current = map;

      if (hasInitial) {
        updatePoint(Number(initialLat), Number(initialLng), false);
      } else {
        getCurrentLocation(false);
      }

      setTimeout(() => {
        if (!cancelled && mapRef.current) mapRef.current.invalidateSize();
      }, 150);
    };

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
        tileLayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Dark OSM, Light Street OSM, and 100% Offline Built-in Vector Map
  useEffect(() => {
    const map = mapRef.current;
    const layer = tileLayerRef.current;
    if (!map || !layer) return;

    if (mapMode === 'offline') {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    } else if (!map.hasLayer(layer)) {
      layer.addTo(map);
    }
  }, [mapMode]);

  const getCurrentLocation = (showErrorToast = true) => {
    if (!navigator.geolocation) {
      if (showErrorToast) toast.error('Browser GPS unavailable. Search or click on the map.');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updatePoint(pos.coords.latitude, pos.coords.longitude, true, 16);
        setDetectingGps(false);
      },
      () => {
        setDetectingGps(false);
        if (showErrorToast) {
          toast('Could not detect GPS. Click or search anywhere on the map.');
        }
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
    );
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`
      );
      if (res.ok) {
        const results = await res.json();
        if (results && results.length > 0) {
          const hit = results[0];
          updatePoint(parseFloat(hit.lat), parseFloat(hit.lon), true, 15);
          return;
        }
      }
      throw new Error('Nominatim miss');
    } catch {
      // Offline country match fallback from bundled world-atlas dataset
      const needle = q.toLowerCase();
      const offlineHit = WORLD_COUNTRIES.features.find((f) =>
        f.properties?.name?.toLowerCase().includes(needle)
      );
      if (offlineHit) {
        const center = getGeometryCenter(offlineHit.geometry);
        if (center) {
          updatePoint(center[0], center[1], true, 5);
          return;
        }
      }
      toast.error('Place not found. Click directly on the map or enter coordinates.');
    } finally {
      setSearching(false);
    }
  };

  const handleManualSync = (nextLat, nextLng) => {
    setLatInput(nextLat);
    setLngInput(nextLng);
    const parsedLat = parseFloat(nextLat);
    const parsedLng = parseFloat(nextLng);
    if (
      !Number.isNaN(parsedLat) &&
      !Number.isNaN(parsedLng) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLng >= -180 &&
      parsedLng <= 180
    ) {
      setLocation({ lat: parsedLat, lng: parsedLng });
      const L = leafletRef.current;
      const map = mapRef.current;
      if (L && map) {
        if (!markerRef.current) {
          updatePoint(parsedLat, parsedLng, true, 14);
        } else {
          markerRef.current.setLatLng([parsedLat, parsedLng]);
          map.panTo([parsedLat, parsedLng]);
        }
      }
    } else {
      setLocation(null);
    }
  };

  const handleConfirm = () => {
    if (!location) {
      toast.error('Click anywhere on the map or use GPS to select a location.');
      return;
    }
    onLocationSelect({
      latitude: location.lat,
      longitude: location.lng,
      accuracy: 'map',
      method: 'map',
    });
  };

  const cycleMapMode = () => {
    setMapMode((prev) => (prev === 'dark' ? 'street' : prev === 'street' ? 'offline' : 'dark'));
  };

  const modeLabel =
    mapMode === 'dark' ? 'Dark Street' : mapMode === 'street' ? 'Light Street' : 'Offline Vector';

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <style>{`
        .agni-leaflet-root.leaflet-container {
          background: #09090b;
          font-family: inherit;
        }
        .agni-map-dark .leaflet-tile-pane {
          filter: invert(93%) hue-rotate(180deg) brightness(95%) contrast(92%);
        }
        .agni-map-tooltip {
          background: #111114 !important;
          color: #f4f4f5 !important;
          border: 1px solid #3f3f46 !important;
          border-radius: 4px !important;
          font-size: 11px !important;
          padding: 2px 6px !important;
          box-shadow: none !important;
        }
      `}</style>

      <div className="w-full max-w-2xl bg-[#111114] border border-zinc-800 rounded-[4px] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[4px] bg-red-950/40 border border-red-900/70 flex items-center justify-center text-red-500">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Select Location</h2>
              <p className="text-xs text-zinc-400">
                Scroll to zoom, search a place, or click/drag the pin anywhere on the map.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-[4px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & GPS Bar */}
        <div className="px-6 py-3 border-b border-zinc-800/80 bg-[#0D0D10] flex flex-wrap gap-2">
          <form onSubmit={handleSearch} className="flex-1 flex gap-2 min-w-[220px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search city, campus, street..."
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none pl-9 pr-3 py-1.5 text-sm text-white placeholder:text-zinc-600 rounded-[4px]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white rounded-[4px] inline-flex items-center gap-1.5"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Find'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => getCurrentLocation(true)}
            disabled={detectingGps}
            className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-medium text-zinc-200 rounded-[4px] inline-flex items-center gap-1.5"
          >
            {detectingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
            ) : (
              <Navigation className="w-3.5 h-3.5 text-red-500" />
            )}
            Use My GPS
          </button>
        </div>

        {/* Interactive World Map Viewport */}
        <div className="relative w-full h-72 sm:h-80 bg-[#09090B] border-b border-zinc-800">
          <div
            ref={mapContainerRef}
            className={`w-full h-full z-0 agni-leaflet-root ${
              mapMode === 'dark' ? 'agni-map-dark' : ''
            }`}
          />
          <button
            type="button"
            onClick={cycleMapMode}
            title="Switch map layer (Dark Street / Light Street / Offline Vector)"
            className="absolute top-3 right-3 z-[400] px-2.5 py-1.5 bg-[#111114]/90 hover:bg-[#18181B] border border-zinc-700 text-zinc-200 text-xs font-medium rounded-[4px] inline-flex items-center gap-1.5 shadow-sm"
          >
            <Layers className="w-3.5 h-3.5 text-zinc-400" />
            {modeLabel}
          </button>
        </div>

        {/* Footer Coordinates + Actions */}
        <div className="px-6 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Latitude</label>
              <input
                type="number"
                step="any"
                value={latInput}
                onChange={(e) => handleManualSync(e.target.value, lngInput)}
                placeholder="12.825080"
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-1.5 text-sm font-mono text-white rounded-[4px]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Longitude</label>
              <input
                type="number"
                step="any"
                value={lngInput}
                onChange={(e) => handleManualSync(latInput, e.target.value)}
                placeholder="80.045986"
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-1.5 text-sm font-mono text-white rounded-[4px]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white rounded-[4px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!location}
              className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 text-white text-sm font-medium rounded-[4px] inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Confirm Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
