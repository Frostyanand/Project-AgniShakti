'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Shield, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';

const PYTHON_API_URL = process.env.NEXT_PUBLIC_PYTHON_API_URL || 'http://127.0.0.1:8000';

/**
 * ZoneEditorModal — Interactive polygon mask editor for sanctioned flame zones (e.g. stoves, furnaces)
 */
export default function ZoneEditorModal({ camera, onClose }) {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const [polygons, setPolygons] = useState([]);
  const [activePoints, setActivePoints] = useState([]);
  const [saving, setSaving] = useState(false);

  // Attach preview stream so the operator draws polygons accurately over live FOV
  useEffect(() => {
    if (camera.streamType !== 'webcam') return;
    let stream = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: camera.source ? { deviceId: { exact: camera.source } } : true })
      .then((s) => {
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => {});

    return () => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [camera.source, camera.streamType]);

  // Redraw polygons whenever points change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Completed sanctioned zones (Amber exclusion mask)
    polygons.forEach((poly) => {
      if (poly.length < 3) return;
      ctx.beginPath();
      poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(217, 119, 6, 0.25)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#D97706';
      ctx.stroke();
    });

    // Current polygon in progress
    if (activePoints.length > 0) {
      ctx.beginPath();
      activePoints.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      activePoints.forEach(([x, y]) => {
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(x - 4, y - 4, 8, 8);
      });
    }
  }, [polygons, activePoints]);

  const handleCanvasClick = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * canvas.height);
    setActivePoints((prev) => [...prev, [x, y]]);
  };

  const commitPolygon = () => {
    if (activePoints.length < 3) {
      toast.error('Place at least 3 vertices to close a sanctioned zone.');
      return;
    }
    setPolygons((prev) => [...prev, activePoints]);
    setActivePoints([]);
  };

  const saveZones = async () => {
    setSaving(true);
    try {
      const finalPolys = activePoints.length >= 3 ? [...polygons, activePoints] : polygons;
      const res = await fetch(`${PYTHON_API_URL}/zones/${camera.cameraId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ polygons: finalPolys }),
      });
      if (!res.ok) throw new Error('Failed to save zones');
      toast.success(`Saved ${finalPolys.length} sanctioned flame zone${finalPolys.length === 1 ? '' : 's'}.`);
      onClose();
    } catch (err) {
      toast.error(err?.message || 'AI backend offline or zone save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-3xl bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
        <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="w-4 h-4 text-amber-500" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Sanctioned Flame Zones &mdash; {camera.label}
              </h2>
              <p className="font-mono text-[11px] text-zinc-500">
                Click vertices to define controlled burners or hearths excluded from escalation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative bg-black aspect-video border-b border-zinc-800">
          {camera.streamType === 'webcam' && (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-contain"
            />
          )}
          <canvas
            ref={canvasRef}
            width={960}
            height={540}
            onClick={handleCanvasClick}
            className="absolute inset-0 w-full h-full cursor-crosshair"
          />
          <div className="absolute top-3 left-3 px-2.5 py-1 bg-black/85 border border-zinc-800 font-mono text-[10px] text-zinc-300 pointer-events-none">
            ZONES: {polygons.length} &bull; ACTIVE VERTICES: {activePoints.length}
          </div>
        </div>

        <div className="p-4 bg-[#09090B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={commitPolygon}
              disabled={activePoints.length < 3}
              className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 disabled:opacity-40 text-xs font-mono uppercase tracking-wider text-white rounded-[2px]"
            >
              Close Polygon
            </button>
            <button
              type="button"
              onClick={() => {
                setPolygons([]);
                setActivePoints([]);
              }}
              className="px-3 py-1.5 border border-zinc-800 hover:border-red-800 text-xs font-mono uppercase tracking-wider text-zinc-400 hover:text-red-400 rounded-[2px] flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear All
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 border border-zinc-800 text-zinc-300 text-xs rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveZones}
              disabled={saving}
              className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium rounded-[2px] flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Exclusion Zones'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
