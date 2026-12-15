'use client';

import React, { useEffect, useState } from 'react';
import { Camera, CheckSquare, Loader2, RefreshCw, Square, Video, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/apiFetch';

/**
 * CameraDiscoveryModal — Enumerates all locally attached optical devices, lets users
 * deselect any device or rename feeds before batch provisioning, plus RTSP stream addition.
 */
export default function CameraDiscoveryModal({ houses, defaultHouseId, existingCameras, onClose, onAdded }) {
  const [tab, setTab] = useState('detect'); // 'detect' | 'rtsp'
  const [selectedHouseId, setSelectedHouseId] = useState(defaultHouseId || houses[0]?.houseId || '');
  const [scanning, setScanning] = useState(false);
  const [discovered, setDiscovered] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  // RTSP form
  const [rtspLabel, setRtspLabel] = useState('');
  const [rtspUrl, setRtspUrl] = useState('');

  const existingSources = new Set(
    (existingCameras || []).map((cam) => cam.source)
  );

  const scanConnectedDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      toast.error('Browser media enumeration is unavailable in this environment.');
      return;
    }

    setScanning(true);
    let tempStream = null;
    try {
      // Request permission briefly so browser exposes real device labels instead of blank strings
      tempStream = await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => null);
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');

      setDiscovered(
        videoInputs.map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Optical Channel ${idx + 1}`,
          customLabel: d.label ? d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i, '').trim() : `Perimeter Cam ${idx + 1}`,
          selected: !existingSources.has(d.deviceId),
          alreadyAdded: existingSources.has(d.deviceId),
        }))
      );
    } catch {
      toast.error('Unable to inspect connected cameras. Verify browser camera permissions.');
    } finally {
      if (tempStream) {
        tempStream.getTracks().forEach((t) => t.stop());
      }
      setScanning(false);
    }
  };

  useEffect(() => {
    scanConnectedDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSelect = (deviceId) => {
    setDiscovered((prev) =>
      prev.map((item) =>
        item.deviceId === deviceId ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const updateLabel = (deviceId, nextLabel) => {
    setDiscovered((prev) =>
      prev.map((item) =>
        item.deviceId === deviceId ? { ...item, customLabel: nextLabel } : item
      )
    );
  };

  const handleBatchProvision = async () => {
    if (!selectedHouseId) {
      toast.error('Select a target property first.');
      return;
    }
    const chosen = discovered.filter((d) => d.selected && !d.alreadyAdded);
    if (chosen.length === 0) {
      toast.error('Select at least one camera to provision.');
      return;
    }

    setSubmitting(true);
    let addedCount = 0;
    try {
      for (const cam of chosen) {
        const res = await apiFetch('/api/cameras', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            houseId: selectedHouseId,
            label: cam.customLabel.trim() || cam.label,
            source: cam.deviceId,
            streamType: 'webcam',
          }),
        });
        if (res.ok) addedCount += 1;
      }

      if (addedCount > 0) {
        toast.success(`Provisioned ${addedCount} camera${addedCount > 1 ? 's' : ''}.`);
        onAdded?.();
        onClose();
      } else {
        toast.error('No cameras could be saved.');
      }
    } catch {
      toast.error('Failed while adding selected cameras.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRtspProvision = async (e) => {
    e.preventDefault();
    if (!selectedHouseId || !rtspLabel.trim() || !rtspUrl.trim()) {
      toast.error('Complete property, label, and stream URL.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/cameras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          houseId: selectedHouseId,
          label: rtspLabel.trim(),
          source: rtspUrl.trim(),
          streamType: 'rtsp',
        }),
      });
      if (!res.ok) throw new Error('Failed to add RTSP camera');
      toast.success(`Added stream "${rtspLabel.trim()}".`);
      onAdded?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Unable to add network camera');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCount = discovered.filter((d) => d.selected && !d.alreadyAdded).length;

  return (
    <div
      className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-red-500">
              Hardware &amp; Stream Provisioning
            </p>
            <h2 className="text-lg font-semibold text-white">Add Surveillance Cameras</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white border border-transparent hover:border-zinc-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Property selector + tabs */}
        <div className="px-6 pt-5 space-y-4">
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
              Assign to Property
            </label>
            <select
              value={selectedHouseId}
              onChange={(e) => setSelectedHouseId(e.target.value)}
              className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
            >
              {houses.map((h) => (
                <option key={h.houseId} value={h.houseId}>
                  {h.address}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 border border-zinc-800 bg-[#09090B]">
            <button
              type="button"
              onClick={() => setTab('detect')}
              className={`py-2 text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 ${
                tab === 'detect' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" /> Connected Cameras ({discovered.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('rtsp')}
              className={`py-2 text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 ${
                tab === 'rtsp' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" /> RTSP / IP Stream
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6">
          {tab === 'detect' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  Deselect any camera you wish to exclude before provisioning.
                </span>
                <button
                  type="button"
                  onClick={scanConnectedDevices}
                  disabled={scanning}
                  className="font-mono text-[11px] uppercase tracking-wider text-white hover:text-red-400 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                  Re-scan
                </button>
              </div>

              {scanning ? (
                <div className="py-10 border border-zinc-800 bg-[#09090B] flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 text-red-500 animate-spin" />
                  <p className="font-mono text-xs text-zinc-400">Probing attached video hardware...</p>
                </div>
              ) : discovered.length === 0 ? (
                <div className="py-10 border border-zinc-800 bg-[#09090B] text-center px-4">
                  <p className="text-sm text-zinc-300">No local cameras detected</p>
                  <p className="text-xs text-zinc-500 mt-1">
                    Connect a USB webcam or switch to the RTSP / IP Stream tab for NVR feeds.
                  </p>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto border border-zinc-800 divide-y divide-zinc-800 bg-[#09090B]">
                  {discovered.map((cam) => (
                    <div
                      key={cam.deviceId}
                      className={`p-3 flex items-center gap-3 ${cam.alreadyAdded ? 'opacity-50' : ''}`}
                    >
                      <button
                        type="button"
                        disabled={cam.alreadyAdded}
                        onClick={() => toggleSelect(cam.deviceId)}
                        className="text-white hover:text-red-400 disabled:cursor-not-allowed shrink-0"
                        aria-label={`Select ${cam.label}`}
                      >
                        {cam.selected && !cam.alreadyAdded ? (
                          <CheckSquare className="w-4 h-4 text-red-500" />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-600" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={cam.customLabel}
                          disabled={cam.alreadyAdded}
                          onChange={(e) => updateLabel(cam.deviceId, e.target.value)}
                          className="w-full bg-transparent border-b border-zinc-800 focus:border-zinc-400 outline-none text-sm text-white pb-0.5"
                        />
                        <p className="font-mono text-[10px] text-zinc-500 truncate mt-1">
                          HW: {cam.label} &bull; {cam.deviceId.slice(0, 18)}...
                        </p>
                      </div>

                      {cam.alreadyAdded && (
                        <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-zinc-800 text-zinc-400 shrink-0">
                          Linked
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-900 text-zinc-300 text-xs font-medium rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedCount === 0}
                  onClick={handleBatchProvision}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-medium rounded-[2px] flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Add {selectedCount > 0 ? `${selectedCount} Selected` : 'Selected'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRtspProvision} className="space-y-4">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Camera Label
                </label>
                <input
                  type="text"
                  value={rtspLabel}
                  onChange={(e) => setRtspLabel(e.target.value)}
                  placeholder="Loading Dock East"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  RTSP / HTTP Stream Endpoint
                </label>
                <input
                  type="text"
                  value={rtspUrl}
                  onChange={(e) => setRtspUrl(e.target.value)}
                  placeholder="rtsp://192.168.1.40:554/stream1"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm font-mono text-white rounded-[2px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-900 text-zinc-300 text-xs font-medium rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-medium rounded-[2px] flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Provision Network Stream
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
