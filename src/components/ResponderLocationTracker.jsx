'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Navigation, Wifi, WifiOff, AlertCircle, CheckCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/apiFetch';

/**
 * ResponderLocationTracker — Real-time GPS telemetry bar for fire station units
 */
const ResponderLocationTracker = ({ responderId, responderEmail, onStatusChange }) => {
  const [isTracking, setIsTracking] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const watchIdRef = useRef(null);
  const updateIntervalRef = useRef(null);
  const latestLocationRef = useRef(null);

  useEffect(() => {
    startTracking();
    return () => stopTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startTracking = () => {
    if (!navigator.geolocation) {
      setError('Geolocation unsupported by browser.');
      setIsTracking(false);
      onStatusChange?.('INACTIVE', 'GPS not supported');
      return;
    }

    setError(null);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const location = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: Date.now(),
        };
        latestLocationRef.current = location;
        setCurrentLocation(location);
        setAccuracy(position.coords.accuracy);
        setLastUpdate(new Date());
        setIsTracking(true);
        setError(null);
        updateLocationInFirestore(location);
      },
      (geoError) => {
        handleLocationError(geoError);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    updateIntervalRef.current = setInterval(() => {
      if (latestLocationRef.current) {
        updateLocationInFirestore(latestLocationRef.current);
      }
    }, 10000);

    onStatusChange?.('ACTIVE', 'GPS tracking active');
  };

  const stopTracking = () => {
    if (watchIdRef.current) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (updateIntervalRef.current) {
      clearInterval(updateIntervalRef.current);
      updateIntervalRef.current = null;
    }
    setIsTracking(false);
    onStatusChange?.('OFFLINE', 'GPS tracking stopped');
    updateResponderStatus('OFFLINE');
  };

  const updateLocationInFirestore = async (location) => {
    try {
      await apiFetch('/api/responder/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responderId,
          responderEmail,
          location: {
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy: location.accuracy,
          },
          status: 'ONLINE',
        }),
      });
    } catch {
      // Non-fatal background heartbeat
    }
  };

  const updateResponderStatus = async (status) => {
    try {
      await apiFetch('/api/responder/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ responderId, responderEmail, status }),
      });
    } catch {
      // Non-fatal
    }
  };

  const handleLocationError = (geoError) => {
    let errorMessage = 'Unable to acquire unit GPS fix';
    if (geoError.code === geoError.PERMISSION_DENIED) {
      errorMessage = 'Unit GPS permission denied.';
      onStatusChange?.('INACTIVE', 'GPS permission denied');
    } else if (geoError.code === geoError.POSITION_UNAVAILABLE) {
      errorMessage = 'Unit GPS unavailable.';
      onStatusChange?.('INACTIVE', 'GPS unavailable');
    } else if (geoError.code === geoError.TIMEOUT) {
      errorMessage = 'GPS request timed out.';
    }

    setError(errorMessage);
    setIsTracking(false);
    if (geoError.code !== geoError.TIMEOUT) {
      updateResponderStatus('INACTIVE');
    }
  };

  return (
    <div className="bg-[#111114] border border-zinc-800 rounded-[2px] p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 border flex items-center justify-center rounded-[2px] ${
              isTracking
                ? 'border-emerald-800 bg-emerald-950/30 text-emerald-400'
                : error
                  ? 'border-red-900 bg-red-950/30 text-red-500'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-white">Station Dispatch GPS Beacon</span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border ${
                  isTracking
                    ? 'border-emerald-800 text-emerald-400'
                    : 'border-zinc-800 text-zinc-500'
                }`}
              >
                {isTracking ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isTracking ? 'Online' : error ? 'Inactive' : 'Offline'}
              </span>
            </div>
            <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
              {currentLocation && isTracking
                ? `${currentLocation.latitude.toFixed(5)}, ${currentLocation.longitude.toFixed(5)} (±${Math.round(accuracy || 0)}m) · Updated ${lastUpdate?.toLocaleTimeString() || ''}`
                : error || 'Enable unit location sharing for proximity-based fire dispatch.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {currentLocation && isTracking && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-400 font-mono">
              <CheckCircle className="w-3.5 h-3.5" /> Dispatch Ready
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (isTracking) {
                stopTracking();
                toast('GPS beacon paused.');
              } else {
                startTracking();
              }
            }}
            className={`px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider border rounded-[2px] transition-colors ${
              isTracking
                ? 'border-red-900/70 bg-red-950/30 text-red-400 hover:bg-red-950/60'
                : 'border-zinc-700 bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            {isTracking ? 'Pause Beacon' : 'Start Beacon'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center gap-2 text-xs text-zinc-400">
          <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>{error} Dispatch alerts routed by static station GPS remain active.</span>
        </div>
      )}
    </div>
  );
};

export default ResponderLocationTracker;
