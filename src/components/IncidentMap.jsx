'use client';

import React, { useEffect, useRef } from 'react';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';
import 'leaflet/dist/leaflet.css';

const WORLD_COUNTRIES = feature(worldAtlas, worldAtlas.objects.countries);

/**
 * IncidentMap — Embedded, keyless interactive map for responder dispatch.
 * Layers live OpenStreetMap tiles (dark-styled) over a bundled offline vector world base.
 */
export default function IncidentMap({ lat, lng, label = 'Incident Site', unitLat = null, unitLng = null }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef([]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current) return;

      const hasCoords = lat != null && lng != null && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng));
      const center = hasCoords ? [Number(lat), Number(lng)] : [20.5937, 78.9629];

      const map = L.map(containerRef.current, {
        center,
        zoom: hasCoords ? 15 : 3,
        minZoom: 2,
        maxZoom: 19,
        scrollWheelZoom: false,
        zoomControl: true,
        attributionControl: false,
      });

      const vectorPane = map.createPane('offlineVectorPane');
      vectorPane.style.zIndex = 150;

      L.geoJSON(WORLD_COUNTRIES, {
        pane: 'offlineVectorPane',
        interactive: false,
        style: {
          fillColor: '#18181B',
          fillOpacity: 1,
          color: '#3F3F46',
          weight: 0.8,
        },
      }).addTo(map);

      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 });
      osm.on('tileerror', () => {
        if (!map._agniEsriFallback) {
          map._agniEsriFallback = true;
          L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            { maxZoom: 18 }
          ).addTo(map);
        }
      });
      osm.addTo(map);

      mapRef.current = map;
      setTimeout(() => {
        if (!cancelled && mapRef.current) mapRef.current.invalidateSize();
      }, 120);
    };

    init();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layersRef.current = [];
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const syncMarkers = async () => {
      const map = mapRef.current;
      if (!map || lat == null || lng == null) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !mapRef.current) return;

      layersRef.current.forEach((l) => map.removeLayer(l));
      layersRef.current = [];

      const siteLat = Number(lat);
      const siteLng = Number(lng);
      if (Number.isNaN(siteLat) || Number.isNaN(siteLng)) return;

      const siteIcon = L.divIcon({
        className: 'agni-site-pin',
        html: `<div style="width:16px;height:16px;background:#DC2626;border:2px solid #FFFFFF;border-radius:9999px;box-shadow:0 0 0 6px rgba(220,38,38,0.28);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const siteMarker = L.marker([siteLat, siteLng], { icon: siteIcon })
        .bindTooltip(label || 'Incident Site', { direction: 'top', className: 'agni-inc-tooltip' })
        .addTo(map);
      layersRef.current.push(siteMarker);

      if (unitLat != null && unitLng != null && !Number.isNaN(Number(unitLat)) && !Number.isNaN(Number(unitLng))) {
        const uLat = Number(unitLat);
        const uLng = Number(unitLng);
        const unitIcon = L.divIcon({
          className: 'agni-unit-pin',
          html: `<div style="width:12px;height:12px;background:#3B82F6;border:2px solid #FFFFFF;border-radius:9999px;box-shadow:0 0 0 4px rgba(59,130,246,0.25);"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        });
        const unitMarker = L.marker([uLat, uLng], { icon: unitIcon })
          .bindTooltip('Your Unit', { direction: 'top', className: 'agni-inc-tooltip' })
          .addTo(map);
        const routeLine = L.polyline(
          [
            [uLat, uLng],
            [siteLat, siteLng],
          ],
          { color: '#DC2626', weight: 1.5, dashArray: '4 4', opacity: 0.7 }
        ).addTo(map);
        layersRef.current.push(unitMarker, routeLine);
        map.fitBounds(
          [
            [siteLat, siteLng],
            [uLat, uLng],
          ],
          { padding: [36, 36], maxZoom: 15 }
        );
      } else {
        map.setView([siteLat, siteLng], 15, { animate: false });
      }
    };

    syncMarkers();
    return () => {
      cancelled = true;
    };
  }, [lat, lng, label, unitLat, unitLng]);

  return (
    <div className="relative w-full h-48 sm:h-52 bg-[#09090B] rounded-[4px] border border-zinc-800 overflow-hidden">
      <style>{`
        .agni-inc-map.leaflet-container { background: #09090b; font-family: inherit; }
        .agni-inc-map .leaflet-tile-pane { filter: invert(93%) hue-rotate(180deg) brightness(95%) contrast(92%); }
        .agni-inc-tooltip {
          background: #111114 !important;
          color: #f4f4f5 !important;
          border: 1px solid #3f3f46 !important;
          border-radius: 4px !important;
          font-size: 11px !important;
          padding: 2px 6px !important;
          box-shadow: none !important;
        }
      `}</style>
      <div ref={containerRef} className="w-full h-full agni-inc-map" />
    </div>
  );
}
