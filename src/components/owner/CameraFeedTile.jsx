'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Pause, Play, Shield, Trash2, Video } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/apiFetch';
import { drawDetectionBoxes } from '@/lib/drawDetections';

const PYTHON_API_URL = process.env.NEXT_PUBLIC_PYTHON_API_URL || 'http://127.0.0.1:8000';

export default function CameraFeedTile({
  camera,
  houseAddress,
  activeAlert,
  onToggleMonitoring,
  onCameraDeleted,
  onOpenZones,
  onAlertTriggered,
}) {
  const videoRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);

  const [isMonitoring, setIsMonitoring] = useState(Boolean(camera.isMonitoring));
  const [streamError, setStreamError] = useState(false);
  const [busyToggle, setBusyToggle] = useState(false);
  const [telemetry, setTelemetry] = useState({ detections: [], frameW: 0, frameH: 0, lastAt: null });

  useEffect(() => {
    setIsMonitoring(Boolean(camera.isMonitoring));
  }, [camera.isMonitoring]);

  // Attach webcam stream when camera.streamType === 'webcam'
  useEffect(() => {
    if (camera.streamType !== 'webcam') return;
    let stream = null;
    let cancelled = false;

    const attachWebcam = async () => {
      try {
        setStreamError(false);
        stream = await navigator.mediaDevices.getUserMedia({
          video: camera.source ? { deviceId: { exact: camera.source } } : true,
        });
        if (!cancelled && videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        // Fallback to any video device if exact deviceId is unavailable
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
          if (!cancelled && videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        } catch {
          if (!cancelled) setStreamError(true);
        }
      }
    };

    attachWebcam();

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [camera.source, camera.streamType]);

  // Clear overlay when monitoring stops
  useEffect(() => {
    if (!isMonitoring && overlayCanvasRef.current) {
      drawDetectionBoxes(overlayCanvasRef.current, 1, 1, []);
      setTelemetry((prev) => ({ ...prev, detections: [] }));
    }
  }, [isMonitoring]);

  // 2 FPS analysis + live bounding box HUD loop for webcam feeds
  useEffect(() => {
    if (!isMonitoring || camera.streamType !== 'webcam') return;

    let inFlight = false;
    const interval = setInterval(() => {
      if (inFlight) return;
      const video = videoRef.current;
      const captureCanvas = captureCanvasRef.current;
      if (!video || !captureCanvas || video.videoWidth === 0 || video.paused) return;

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
          formData.append('file', blob, 'frame.jpg');
          formData.append('camera_id', camera.cameraId);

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
            setTelemetry({
              detections: boxes,
              frameW,
              frameH,
              lastAt: new Date().toLocaleTimeString(),
            });

            if (result.detection && result.imageId) {
              const blockingStatuses = [
                'PENDING',
                'CONFIRMED_BY_AI',
                'CONFIRMED_BY_GEMINI',
                'SENDING_NOTIFICATIONS',
                'DISPATCHED',
                'EN_ROUTE',
                'ON_SCENE',
                'NOTIFIED_COOLDOWN',
              ];
              const isBlocked = activeAlert && blockingStatuses.includes(activeAlert.status);

              if (!isBlocked) {
                const triggerRes = await apiFetch('/api/alerts/client-trigger', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    cameraId: camera.cameraId,
                    imageId: result.imageId,
                    imageBase64: result.imageBase64 || null,
                    className: result.detection.class,
                    confidence: result.detection.confidence,
                    bbox: result.detection.bbox,
                    verifierBgProb: result.detection.verifier_bg_prob,
                    timestamp: new Date().toISOString(),
                  }),
                });
                if (triggerRes.ok) {
                  const triggerJson = await triggerRes.json();
                  if (triggerJson.alertId) {
                    const previewUrl = result.imageBase64
                      ? result.imageBase64.startsWith('data:')
                        ? result.imageBase64
                        : `data:image/jpeg;base64,${result.imageBase64}`
                      : `/api/snapshots/${result.imageId}`;
                    onAlertTriggered?.({
                      alertId: triggerJson.alertId,
                      cameraId: camera.cameraId,
                      houseId: camera.houseId,
                      status: triggerJson.status || 'CONFIRMED_BY_AI',
                      isMockDrill: false,
                      imageUrl: previewUrl,
                      detectionData: {
                        className: result.detection.class,
                        confidence: result.detection.confidence,
                        bbox: result.detection.bbox,
                      },
                      createdAt: new Date().toISOString(),
                    });
                  }
                }
              }
            }
          } catch {
            // Silent frame drop on transient disconnect
          } finally {
            inFlight = false;
          }
        },
        'image/jpeg',
        0.82
      );
    }, 500);

    return () => clearInterval(interval);
  }, [isMonitoring, camera.cameraId, camera.houseId, camera.streamType, activeAlert, onAlertTriggered]);

  const handleToggle = async () => {
    setBusyToggle(true);
    const nextState = !isMonitoring;
    const endpoint = nextState ? '/api/monitoring/start' : '/api/monitoring/stop';
    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cameraId: camera.cameraId }),
      });
      if (!res.ok) throw new Error('Failed to update monitoring');
      setIsMonitoring(nextState);
      toast.success(nextState ? `${camera.label} monitoring armed` : `${camera.label} monitoring disarmed`);
      onToggleMonitoring?.();
    } catch (err) {
      toast.error(err?.message || 'Unable to change monitoring state');
    } finally {
      setBusyToggle(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Remove camera "${camera.label}"?`)) return;
    try {
      const res = await apiFetch('/api/cameras', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cameraId: camera.cameraId }),
      });
      if (!res.ok) throw new Error('Failed to delete camera');
      toast.success(`Removed ${camera.label}`);
      onCameraDeleted?.();
    } catch (err) {
      toast.error(err?.message || 'Delete failed');
    }
  };

  const topDetection = telemetry.detections[0];

  return (
    <div className="bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden flex flex-col">
      {/* Top Camera Telemetry Strip */}
      <div className="px-4 py-2.5 border-b border-zinc-800 bg-[#09090B] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isMonitoring ? 'bg-red-500 animate-pulse' : 'bg-zinc-600'
              }`}
            />
            <h3 className="text-sm font-medium text-white truncate">{camera.label}</h3>
            <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-zinc-800 text-zinc-400">
              {camera.streamType === 'rtsp' ? 'RTSP' : 'OPTICAL'}
            </span>
          </div>
          {houseAddress && (
            <p className="font-mono text-[10px] text-zinc-500 truncate mt-0.5">{houseAddress}</p>
          )}
        </div>

        <span
          className={`font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 border shrink-0 ${
            isMonitoring
              ? 'border-red-900 bg-red-950/40 text-red-400'
              : 'border-zinc-800 bg-zinc-900 text-zinc-500'
          }`}
        >
          {isMonitoring ? 'ARMED' : 'STANDBY'}
        </span>
      </div>

      {/* Video Viewport with Live Canvas Bounding Box Overlay */}
      <div className="relative aspect-video bg-black border-b border-zinc-800 overflow-hidden">
        {camera.streamType === 'webcam' ? (
          streamError ? (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-4">
              <Camera className="w-7 h-7 text-zinc-600 mb-2" />
              <p className="text-xs text-zinc-400 font-medium">Optical feed offline or permission blocked</p>
              <p className="font-mono text-[10px] text-zinc-600 mt-1 truncate max-w-full">
                ID: {camera.source}
              </p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-contain"
              />
              <canvas ref={captureCanvasRef} className="hidden" />
              <canvas
                ref={overlayCanvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />
            </>
          )
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#09090B]">
            <Video className="w-7 h-7 text-zinc-500 mb-2" />
            <p className="font-mono text-xs text-zinc-300">Network Stream Channel</p>
            <p className="font-mono text-[10px] text-zinc-500 mt-1 truncate max-w-full">
              {camera.source}
            </p>
            <p className="font-mono text-[10px] text-zinc-600 mt-3">
              {isMonitoring
                ? 'Processed continuously by server inference worker'
                : 'Arm camera to begin RTSP ingestion'}
            </p>
          </div>
        )}

        {/* HUD Readout Overlay (Bottom-Left) */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
          <div className="px-2 py-1 bg-black/80 border border-zinc-800 font-mono text-[10px] text-zinc-300">
            {topDetection
              ? `DETECT: ${String(topDetection.class).toUpperCase()} (${(
                  Number(topDetection.confidence || 0) * 100
                ).toFixed(0)}%)`
              : isMonitoring
                ? 'SCAN: CLEAR'
                : 'IDLE'}
          </div>
          {telemetry.lastAt && isMonitoring && (
            <div className="px-2 py-1 bg-black/80 border border-zinc-800 font-mono text-[10px] text-zinc-500">
              {telemetry.lastAt}
            </div>
          )}
        </div>
      </div>

      {/* Camera Action Strip */}
      <div className="p-3 flex items-center justify-between gap-2 bg-[#111114]">
        <button
          type="button"
          onClick={handleToggle}
          disabled={busyToggle}
          className={`flex-1 py-2 px-3 text-xs font-mono uppercase tracking-wider border rounded-[2px] flex items-center justify-center gap-1.5 transition-colors ${
            isMonitoring
              ? 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-white'
              : 'border-red-700 bg-red-600 hover:bg-red-700 text-white'
          }`}
        >
          {isMonitoring ? (
            <>
              <Pause className="w-3.5 h-3.5" /> Disarm
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" /> Arm AI
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onOpenZones?.(camera)}
          className="py-2 px-3 border border-zinc-800 hover:border-zinc-600 hover:bg-zinc-900 text-zinc-300 text-xs font-mono uppercase tracking-wider rounded-[2px] flex items-center gap-1.5"
          title="Configure Sanctioned Flame Zones"
        >
          <Shield className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Zones</span>
        </button>

        <button
          type="button"
          onClick={handleDelete}
          className="py-2 px-2.5 border border-zinc-800 hover:border-red-800 hover:bg-red-950/30 text-zinc-400 hover:text-red-400 rounded-[2px] transition-colors"
          title="Remove Camera"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
