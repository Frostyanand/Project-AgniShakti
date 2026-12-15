'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Navigation, Loader2, CheckCircle, AlertCircle, X } from 'lucide-react';
import toast from 'react-hot-toast';

/**
 * LocationPicker — GPS auto-discovery + Google Map preview + manual coordinate fallback
 */
const LocationPicker = ({ onLocationSelect, onClose, initialLocation = null }) => {
  const [location, setLocation] = useState(
    initialLocation
      ? { lat: Number(initialLocation.lat ?? initialLocation.latitude), lng: Number(initialLocation.lng ?? initialLocation.longitude) }
      : null
  );
  const [latInput, setLatInput] = useState(
    initialLocation ? String(initialLocation.lat ?? initialLocation.latitude ?? '') : ''
  );
  const [lngInput, setLngInput] = useState(
    initialLocation ? String(initialLocation.lng ?? initialLocation.longitude ?? '') : ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [accuracy, setAccuracy] = useState(null);

  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY_HERE') {
      return;
    }
    if (window.google?.maps) {
      initializeMap();
      return;
    }
    const existingScript = document.querySelector('script[data-agnishakti-gmaps]');
    if (existingScript) {
      existingScript.addEventListener('load', initializeMap);
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-agnishakti-gmaps', 'true');
    script.onload = () => initializeMap();
    script.onerror = () => setError('Map tile preview unavailable; GPS and manual coordinates remain active.');
    document.head.appendChild(script);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!initialLocation) {
      getCurrentLocation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLocation]);

  const initializeMap = () => {
    if (!mapRef.current || !window.google?.maps) return;
    const defaultCenter = location || { lat: 28.6139, lng: 77.2090 };
    const map = new window.google.maps.Map(mapRef.current, {
      center: defaultCenter,
      zoom: 15,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });
    const marker = new window.google.maps.Marker({
      position: defaultCenter,
      map,
      draggable: false,
      icon: {
        path: window.google.maps.SymbolPath.CIRCLE,
        scale: 9,
        fillColor: '#DC2626',
        fillOpacity: 1,
        strokeColor: '#FFFFFF',
        strokeWeight: 2,
      },
    });
    mapInstanceRef.current = map;
    markerRef.current = marker;
    setMapLoaded(true);
  };

  const applyCoords = (lat, lng, acc = 'manual') => {
    const next = { lat, lng };
    setLocation(next);
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setAccuracy(acc);
    setError(null);
    if (mapInstanceRef.current && markerRef.current) {
      mapInstanceRef.current.setCenter(next);
      mapInstanceRef.current.setZoom(16);
      markerRef.current.setPosition(next);
    }
  };

  const getCurrentLocation = () => {
    setLoading(true);
    setError(null);

    if (!navigator.geolocation) {
      setError('Browser geolocation unavailable. Enter coordinates manually below.');
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        applyCoords(position.coords.latitude, position.coords.longitude, position.coords.accuracy);
        setLoading(false);
      },
      (geoErr) => {
        const msg =
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'GPS permission denied. Enter latitude & longitude manually below.'
            : 'GPS unavailable. Enter latitude & longitude manually below.';
        setError(msg);
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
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
      setAccuracy('manual');
      setError(null);
      if (mapInstanceRef.current && markerRef.current) {
        mapInstanceRef.current.setCenter({ lat: parsedLat, lng: parsedLng });
        markerRef.current.setPosition({ lat: parsedLat, lng: parsedLng });
      }
    } else {
      setLocation(null);
    }
  };

  const handleConfirm = () => {
    if (!location) {
      toast.error('Detect GPS or enter valid latitude (-90..90) and longitude (-180..180).');
      return;
    }
    onLocationSelect({
      latitude: location.lat,
      longitude: location.lng,
      accuracy: accuracy ?? 'manual',
      method: accuracy === 'manual' ? 'manual' : 'gps',
    });
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-[#09090B]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 border border-red-900/70 bg-red-950/30 flex items-center justify-center text-red-500">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Property &amp; Station Coordinates</h2>
              <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                GPS Auto-Lock or Manual Coordinate Entry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white border border-transparent hover:border-zinc-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Map preview (only prominent when Google Maps key loads) */}
        <div className="relative bg-[#09090B] border-b border-zinc-800">
          <div
            ref={mapRef}
            className={`w-full ${mapLoaded ? 'h-64' : 'h-28'} bg-[#09090B]`}
          />
          {!mapLoaded && !loading && (
            <div className="absolute inset-0 flex items-center justify-between px-6">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  Coordinate Telemetry Preview
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  {location
                    ? `LOCKED: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`
                    : 'Awaiting GPS lock or manual coordinate entry.'}
                </p>
              </div>
              <button
                type="button"
                onClick={getCurrentLocation}
                className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-mono uppercase tracking-wider text-white flex items-center gap-2 rounded-[2px]"
              >
                <Navigation className="w-3.5 h-3.5 text-red-500" />
                Detect GPS
              </button>
            </div>
          )}

          {loading && (
            <div className="absolute inset-0 bg-black/75 flex items-center justify-center gap-3">
              <Loader2 className="w-4 h-4 text-red-500 animate-spin" />
              <span className="font-mono text-xs uppercase tracking-wider text-zinc-300">
                Acquiring GPS Fix...
              </span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-amber-950/30 border border-amber-800/60 flex items-center gap-2.5 text-xs text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Latitude
              </label>
              <input
                type="number"
                step="any"
                value={latInput}
                onChange={(e) => handleManualSync(e.target.value, lngInput)}
                placeholder="28.613900"
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm font-mono text-white rounded-[2px]"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Longitude
              </label>
              <input
                type="number"
                step="any"
                value={lngInput}
                onChange={(e) => handleManualSync(latInput, e.target.value)}
                placeholder="77.209000"
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm font-mono text-white rounded-[2px]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={getCurrentLocation}
              disabled={loading}
              className="px-3 py-2 border border-zinc-700 hover:bg-zinc-900 text-zinc-300 font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 rounded-[2px]"
            >
              <Navigation className="w-3.5 h-3.5 text-red-500" />
              Re-acquire GPS
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-zinc-800 hover:bg-zinc-900 text-zinc-300 text-xs font-medium rounded-[2px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!location}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-medium rounded-[2px] flex items-center gap-1.5"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                Confirm Location
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LocationPicker;
