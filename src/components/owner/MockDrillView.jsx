'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flame, Loader2, Radio, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';

/**
 * MockDrillView — Intentional fire drill escalation that flows to assigned Fire Responders
 * visibly tagged [MOCK DRILL] so operators can validate station response without false alarm confusion.
 */
export default function MockDrillView({ houses, camerasByHouse, onDrillCreated }) {
  const [houseId, setHouseId] = useState(houses[0]?.houseId || '');
  const houseCams = camerasByHouse[houseId] || [];
  const [cameraId, setCameraId] = useState(houseCams[0]?.cameraId || '');
  const [hazardClass, setHazardClass] = useState('fire');
  const [immediate, setImmediate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastDrill, setLastDrill] = useState(null);

  useEffect(() => {
    const firstHouse = houses[0]?.houseId || '';
    if (!houseId && firstHouse) setHouseId(firstHouse);
  }, [houses, houseId]);

  useEffect(() => {
    const cams = camerasByHouse[houseId] || [];
    if (cams.length > 0 && !cams.some((c) => c.cameraId === cameraId)) {
      setCameraId(cams[0].cameraId);
    } else if (cams.length === 0) {
      setCameraId('');
    }
  }, [houseId, camerasByHouse, cameraId]);

  const handleTriggerDrill = async (e) => {
    e.preventDefault();
    if (!houseId) {
      toast.error('Enroll a property before running a mock drill.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/alerts/mock-drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          houseId,
          cameraId: cameraId || null,
          className: hazardClass,
          immediate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Mock drill failed');

      setLastDrill({
        alertId: data.alertId,
        status: data.status,
        dispatchedTo: data.dispatchedTo,
        immediate,
        createdAt: new Date().toLocaleTimeString(),
      });

      if (immediate) {
        toast.success('Mock drill dispatched directly to Responder Command.');
      } else {
        toast('Mock drill triggered with 30s Owner Abort Window.');
        onDrillCreated?.({
          alertId: data.alertId,
          houseId,
          cameraId: cameraId || 'MOCK_DRILL_PANEL',
          status: data.status || 'CONFIRMED_BY_AI',
          isMockDrill: true,
          detectionData: { className: hazardClass, confidence: 1.0 },
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      toast.error(err?.message || 'Unable to launch mock drill');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-zinc-800 pb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber-500">
          Responder Escalation Exercise
        </p>
        <h2 className="mt-1 text-2xl font-semibold text-white">Emergency Mock Drill</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Verify your end-to-end alert delivery, GPS dispatch routing, and Fire Station console readiness.
        </p>
      </div>

      <div className="p-4 border border-amber-800/60 bg-amber-950/20 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-mono uppercase tracking-wider text-amber-300 font-semibold">
            Live Escalation Notice
          </p>
          <p className="text-zinc-300 mt-1">
            Unlike Video Diagnostics, Mock Drills DO transmit to assigned Fire Station consoles, WhatsApp, and email recipients &mdash; stamped with a prominent <span className="font-mono text-white">[MOCK DRILL]</span> classification so responders never confuse it with an actual emergency.
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleTriggerDrill}
          className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-[2px] p-6 space-y-5"
        >
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
              Target Property
            </label>
            <select
              value={houseId}
              onChange={(e) => setHouseId(e.target.value)}
              disabled={houses.length === 0}
              className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
            >
              {houses.length === 0 ? (
                <option value="">No properties registered</option>
              ) : (
                houses.map((h) => (
                  <option key={h.houseId} value={h.houseId}>
                    {h.address}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Simulated Camera Channel
              </label>
              <select
                value={cameraId}
                onChange={(e) => setCameraId(e.target.value)}
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
              >
                <option value="">Site-Wide Panel Drill</option>
                {houseCams.map((c) => (
                  <option key={c.cameraId} value={c.cameraId}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Simulated Hazard Class
              </label>
              <select
                value={hazardClass}
                onChange={(e) => setHazardClass(e.target.value)}
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
              >
                <option value="fire">Active Flame (fire)</option>
                <option value="smoke">Dense Smoke (smoke)</option>
              </select>
            </div>
          </div>

          <div className="border border-zinc-800 bg-[#09090B] p-4 space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              Dispatch Timing Mode
            </p>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                checked={!immediate}
                onChange={() => setImmediate(false)}
                className="mt-1 accent-red-600"
              />
              <div>
                <span className="block text-sm font-medium text-white">
                  30-Second Owner Abort Window (Standard Flow)
                </span>
                <span className="block text-xs text-zinc-500">
                  Opens the Owner Interrupt countdown first; escalates automatically at 0s unless cancelled.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="radio"
                checked={immediate}
                onChange={() => setImmediate(true)}
                className="mt-1 accent-red-600"
              />
              <div>
                <span className="block text-sm font-medium text-white">
                  Immediate Responder Dispatch
                </span>
                <span className="block text-xs text-zinc-500">
                  Skips the 30-second wait and delivers the [MOCK DRILL] packet straight to Responder Command.
                </span>
              </div>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting || !houseId}
            className="w-full py-3 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] flex items-center justify-center gap-2 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Transmitting Mock Drill
              </>
            ) : (
              <>
                <Radio className="w-4 h-4" /> Initiate Mock Drill Escalation
              </>
            )}
          </button>
        </form>

        <div className="lg:col-span-5 bg-[#111114] border border-zinc-800 rounded-[2px] p-6 flex flex-col justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-4">
              Drill Telemetry Readout
            </p>
            {lastDrill ? (
              <div className="space-y-3 border border-zinc-800 bg-[#09090B] p-4 font-mono text-xs">
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>MOCK DRILL REGISTERED</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-zinc-800">
                  <span className="text-zinc-500">ALERT ID</span>
                  <span className="text-white">{lastDrill.alertId.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">STATUS</span>
                  <span className="text-amber-400">{lastDrill.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">TIME</span>
                  <span className="text-zinc-300">{lastDrill.createdAt}</span>
                </div>
                {lastDrill.dispatchedTo && (
                  <div className="flex justify-between">
                    <span className="text-zinc-500">STATION</span>
                    <span className="text-zinc-200">{lastDrill.dispatchedTo}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-zinc-800 bg-[#09090B] p-6 text-center">
                <Flame className="w-6 h-6 text-zinc-600 mx-auto mb-2" />
                <p className="text-xs text-zinc-400">No drill transmitted in this session.</p>
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-zinc-800 pt-4 text-xs text-zinc-500 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Responders can mark drills Resolved cleanly without polluting analytics.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
