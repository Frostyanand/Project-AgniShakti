'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileVideo,
  Flame,
  Loader2,
  Play,
  Radio,
  ShieldAlert,
  Square,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/apiFetch';
import { drawDetectionBoxes } from '@/lib/drawDetections';

const PYTHON_API_URL = process.env.NEXT_PUBLIC_PYTHON_API_URL || 'http://127.0.0.1:8000';

/**
 * MockDrillView — Supports:
 * 1) Video-Driven Mock Drill: plays a chosen video file through the live AI detector
 *    with bounding boxes and escalates naturally when fire/smoke is detected.
 * 2) Manual Panel Drill: immediate/countdown simulated drill button.
 */
export default function MockDrillView({ houses, camerasByHouse, onDrillCreated }) {
  const [drillMode, setDrillMode] = useState('video'); // 'video' | 'manual'
  const [houseId, setHouseId] = useState(houses[0]?.houseId || '');
  const houseCams = camerasByHouse[houseId] || [];
  const [cameraId, setCameraId] = useState(houseCams[0]?.cameraId || '');
  const [hazardClass, setHazardClass] = useState('fire');
  const [immediate, setImmediate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastDrill, setLastDrill] = useState(null);

  // Video-Driven Mock Drill state
  const [videoFile, setVideoFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [isScanningVideo, setIsScanningVideo] = useState(false);
  const [videoTelemetry, setVideoTelemetry] = useState({ className: null, confidence: 0, triggered: false });

  const videoRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const triggeredThisRunRef = useRef(false);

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

  // Cleanup object URL when file changes/unmounts
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const submitMockDrill = async ({
    detectedClass = hazardClass,
    confidence = 0.99,
    bbox = [180, 120, 460, 380],
    imageId = null,
    imageBase64 = null,
  }) => {
    const res = await apiFetch('/api/alerts/mock-drill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        houseId,
        cameraId: cameraId || null,
        className: detectedClass,
        confidence,
        bbox,
        imageId,
        imageBase64,
        immediate,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || 'Mock drill failed');

    setLastDrill({
      alertId: data.alertId,
      status: data.status,
      className: detectedClass,
      confidence,
      immediate,
      createdAt: new Date().toLocaleTimeString(),
    });

    if (immediate) {
      toast.success('Mock drill dispatched directly to Organization Responders.');
    } else {
      toast('Mock drill triggered with 30s Owner Abort Window.');
      const previewUrl = imageBase64
        ? imageBase64.startsWith('data:')
          ? imageBase64
          : `data:image/jpeg;base64,${imageBase64}`
        : data.detectionImage || null;

      onDrillCreated?.({
        alertId: data.alertId,
        houseId,
        cameraId: cameraId || `drill_${houseId}`,
        status: data.status || 'CONFIRMED_BY_AI',
        isMockDrill: true,
        imageUrl: previewUrl,
        detectionData: { className: detectedClass, confidence, bbox },
        createdAt: new Date().toISOString(),
      });
    }
  };

  // Real-time 2 FPS AI scan over the uploaded drill video
  useEffect(() => {
    if (!isScanningVideo || !videoUrl) return;

    let inFlight = false;
    const drillChannelId = `mockdrill_${houseId || 'site'}`;

    const interval = setInterval(() => {
      if (inFlight) return;
      const video = videoRef.current;
      const captureCanvas = captureCanvasRef.current;
      if (!video || !captureCanvas || video.videoWidth === 0 || video.paused || video.ended) return;

      const MAX_WIDTH = 960;
      const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
      const targetW = Math.round(video.videoWidth * scale);
      const targetH = Math.round(video.videoHeight * scale);
      captureCanvas.width = targetW;
      captureCanvas.height = targetH;

      const ctx = captureCanvas.getContext('2d');
      ctx.drawImage(video, 0, 0, targetW, targetH);

      inFlight = true;
      captureCanvas.toBlob(
        async (blob) => {
          if (!blob) {
            inFlight = false;
            return;
          }
          const formData = new FormData();
          formData.append('file', blob, 'drill_frame.jpg');
          formData.append('camera_id', drillChannelId);

          try {
            const aiRes = await fetch(`${PYTHON_API_URL}/analyze_and_save_frame`, {
              method: 'POST',
              body: formData,
            });
            if (!aiRes.ok) {
              inFlight = false;
              return;
            }
            const result = await aiRes.json();
            const frameW = result.frameWidth || targetW;
            const frameH = result.frameHeight || targetH;
            const boxes = Array.isArray(result.detections)
              ? result.detections
              : result.detection
                ? [result.detection]
                : [];

            drawDetectionBoxes(overlayCanvasRef.current, frameW, frameH, boxes);

            if (result.detection) {
              setVideoTelemetry({
                className: result.detection.class,
                confidence: result.detection.confidence,
                triggered: triggeredThisRunRef.current,
              });

              if (!triggeredThisRunRef.current) {
                triggeredThisRunRef.current = true;
                setVideoTelemetry({
                  className: result.detection.class,
                  confidence: result.detection.confidence,
                  triggered: true,
                });
                await submitMockDrill({
                  detectedClass: result.detection.class,
                  confidence: result.detection.confidence,
                  bbox: result.detection.bbox,
                  imageId: result.imageId,
                  imageBase64: result.imageBase64 || null,
                });
              }
            }
          } catch {
            // Silent transient frame drop
          } finally {
            inFlight = false;
          }
        },
        'image/jpeg',
        0.82
      );
    }, 500);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScanningVideo, videoUrl, houseId, cameraId, immediate]);

  const handleSelectVideo = (file) => {
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setIsScanningVideo(false);
    triggeredThisRunRef.current = false;
    setVideoTelemetry({ className: null, confidence: 0, triggered: false });
    if (overlayCanvasRef.current) {
      drawDetectionBoxes(overlayCanvasRef.current, 1, 1, []);
    }
  };

  const handleStartVideoDrill = async () => {
    if (!houseId) {
      toast.error('Configure your property location before running a mock drill.');
      return;
    }
    if (!videoRef.current || !videoUrl) {
      toast.error('Select a video file first.');
      return;
    }
    triggeredThisRunRef.current = false;
    setVideoTelemetry({ className: null, confidence: 0, triggered: false });
    videoRef.current.currentTime = 0;
    await videoRef.current.play().catch(() => {});
    setIsScanningVideo(true);
    toast('Playing drill video through AI detector...');
  };

  const handleStopVideoDrill = () => {
    setIsScanningVideo(false);
    if (videoRef.current) videoRef.current.pause();
  };

  const handleManualDrill = async (e) => {
    e.preventDefault();
    if (!houseId) {
      toast.error('Configure your property before running a mock drill.');
      return;
    }
    setSubmitting(true);
    try {
      await submitMockDrill({});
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
          Pass a real fire/smoke video to let the AI detect and escalate naturally as a [MOCK DRILL], or trigger a direct panel drill.
        </p>
      </div>

      <div className="p-4 border border-amber-800/60 bg-amber-950/20 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-mono uppercase tracking-wider text-amber-300 font-semibold">
            Live Escalation Notice
          </p>
          <p className="text-zinc-300 mt-1">
            Unlike Video Diagnostics, Mock Drills DO transmit to your organization responders, WhatsApp, and email contacts &mdash; stamped <span className="font-mono text-white">[MOCK DRILL]</span> so responders know it is a training exercise.
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid sm:grid-cols-2 border border-zinc-800 bg-[#111114] max-w-xl">
        <button
          type="button"
          onClick={() => setDrillMode('video')}
          className={`py-2.5 px-4 text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 ${
            drillMode === 'video' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <FileVideo className="w-3.5 h-3.5" /> Video-Triggered Drill
        </button>
        <button
          type="button"
          onClick={() => setDrillMode('manual')}
          className={`py-2.5 px-4 text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 ${
            drillMode === 'manual' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Radio className="w-3.5 h-3.5" /> Manual Panel Drill
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {/* Shared Escalation Timing Controls */}
          <div className="bg-[#111114] border border-zinc-800 rounded-[2px] p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Simulated Camera Channel
                </label>
                <select
                  value={cameraId}
                  onChange={(e) => setCameraId(e.target.value)}
                  className="w-full bg-[#09090B] border border-zinc-800 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                >
                  <option value="">Site-Wide Panel Drill</option>
                  {houseCams.map((c) => (
                    <option key={c.cameraId} value={c.cameraId}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {drillMode === 'manual' && (
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Simulated Hazard Class
                  </label>
                  <select
                    value={hazardClass}
                    onChange={(e) => setHazardClass(e.target.value)}
                    className="w-full bg-[#09090B] border border-zinc-800 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                  >
                    <option value="fire">Active Flame (fire)</option>
                    <option value="smoke">Dense Smoke (smoke)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="border border-zinc-800 bg-[#09090B] p-3.5 space-y-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Dispatch Timing Mode
              </p>
              <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="radio"
                  checked={!immediate}
                  onChange={() => setImmediate(false)}
                  className="mt-0.5 accent-red-600"
                />
                <span className="text-zinc-300">
                  <strong className="text-white">30-Second Abort Countdown</strong> &mdash; Opens the countdown interrupt first before alerting responders.
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="radio"
                  checked={immediate}
                  onChange={() => setImmediate(true)}
                  className="mt-0.5 accent-red-600"
                />
                <span className="text-zinc-300">
                  <strong className="text-white">Immediate Dispatch</strong> &mdash; Sends [MOCK DRILL] straight to Responders on detection.
                </span>
              </label>
            </div>
          </div>

          {drillMode === 'video' ? (
            <div className="bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
              <div className="px-4 py-3 bg-[#09090B] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <label className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-mono uppercase tracking-wider text-white cursor-pointer rounded-[2px] inline-flex items-center gap-2">
                  <FileVideo className="w-3.5 h-3.5 text-amber-400" />
                  {videoFile ? 'Change Video' : 'Choose Drill Video'}
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => handleSelectVideo(e.target.files?.[0])}
                  />
                </label>

                <div className="flex items-center gap-2">
                  {isScanningVideo ? (
                    <button
                      type="button"
                      onClick={handleStopVideoDrill}
                      className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] inline-flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" /> Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartVideoDrill}
                      disabled={!videoUrl || !houseId}
                      className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" /> Run AI Drill Playback
                    </button>
                  )}
                </div>
              </div>

              <div className="relative aspect-video bg-black">
                {videoUrl ? (
                  <>
                    <video
                      ref={videoRef}
                      src={videoUrl}
                      controls
                      muted
                      playsInline
                      onEnded={() => setIsScanningVideo(false)}
                      className="w-full h-full object-contain"
                    />
                    <canvas ref={captureCanvasRef} className="hidden" />
                    <canvas
                      ref={overlayCanvasRef}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                    <FileVideo className="w-7 h-7 text-zinc-600 mb-2" />
                    <p className="text-sm text-zinc-400">
                      Choose a video clip with fire or smoke. Playback runs through the live AI model and naturally triggers a [MOCK DRILL] when detected.
                    </p>
                  </div>
                )}

                {isScanningVideo && (
                  <div className="absolute top-3 left-3 px-2.5 py-1 bg-black/85 border border-amber-700 font-mono text-[10px] text-amber-300 pointer-events-none">
                    {videoTelemetry.triggered
                      ? `DRILL TRIGGERED: ${String(videoTelemetry.className).toUpperCase()} (${Math.round(
                          videoTelemetry.confidence * 100
                        )}%)`
                      : 'AI WATCHING DRILL VIDEO...'}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleManualDrill}
              className="bg-[#111114] border border-zinc-800 rounded-[2px] p-5"
            >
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
                    <Radio className="w-4 h-4" /> Initiate Manual Mock Drill
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Right Telemetry Readout */}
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
                  <span className="text-zinc-500">DETECTED</span>
                  <span className="text-zinc-200">
                    {String(lastDrill.className).toUpperCase()} ({Math.round(Number(lastDrill.confidence) * 100)}%)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">STATUS</span>
                  <span className="text-amber-400">{lastDrill.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">TIME</span>
                  <span className="text-zinc-300">{lastDrill.createdAt}</span>
                </div>
              </div>
            ) : (
              <div className="border border-zinc-800 bg-[#09090B] p-6 text-center">
                <Flame className="w-6 h-6 text-zinc-600 mx-auto mb-2" />
                <p className="text-xs text-zinc-400">
                  {drillMode === 'video'
                    ? 'Awaiting fire or smoke detection in your drill video.'
                    : 'No drill transmitted in this session.'}
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-zinc-800 pt-4 text-xs text-zinc-500 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Responders see [MOCK DRILL] + the exact video frame snapshot.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
