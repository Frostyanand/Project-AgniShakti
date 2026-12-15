'use client';

import React, { useState } from 'react';
import { FileVideo, Info, Loader2, Play, ShieldCheck, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';

const PYTHON_API_URL = process.env.NEXT_PUBLIC_PYTHON_API_URL || 'http://127.0.0.1:8000';

/**
 * VideoDiagnosticsView — Offline accuracy validation against test footage.
 * Runs ?diagnostic=true on Python /video_feed so responder escalation NEVER fires.
 */
export default function VideoDiagnosticsView() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [filename, setFilename] = useState('');

  const handleUpload = async () => {
    if (!selectedFile) {
      toast.error('Select a video file first (.mp4, .mov, .avi).');
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('video', selectedFile);

    try {
      const res = await fetch(`${PYTHON_API_URL}/upload_video`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error('AI server rejected video upload');
      const data = await res.json();
      setFilename(data.filename);
      setStreamUrl(`${PYTHON_API_URL}/video_feed/${data.filename}?diagnostic=true`);
      toast.success('Diagnostic playback started (non-escalating).');
    } catch (err) {
      toast.error(err?.message || 'Ensure Python AI service is running on port 8000.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-zinc-800 pb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
          Offline Accuracy Audit
        </p>
        <h2 className="mt-1 text-2xl font-semibold text-white">
          Site Video Accuracy Diagnostics
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Validate the dual-stage fire &amp; smoke model on sample footage from your premises before arming live feeds.
        </p>
      </div>

      {/* Explicit non-escalation notice */}
      <div className="p-4 border border-zinc-800 bg-[#111114] flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <p className="font-mono uppercase tracking-wider text-emerald-400 font-semibold">
            Sandboxed Diagnostic Run &mdash; Zero Responder Escalation
          </p>
          <p className="text-zinc-400 mt-1">
            Footage processed in this view runs locally with responder alerts, fire-station dispatch, WhatsApp, and email notifications completely disabled. Use <span className="text-white font-medium">Mock Drill</span> when you want to test full emergency escalation.
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload Controls */}
        <div className="lg:col-span-4 bg-[#111114] border border-zinc-800 rounded-[2px] p-5 space-y-5">
          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
              Test Footage File
            </label>
            <label className="block border border-dashed border-zinc-700 hover:border-zinc-500 bg-[#09090B] p-6 text-center cursor-pointer transition-colors">
              <FileVideo className="w-6 h-6 text-zinc-500 mx-auto mb-2" />
              <span className="block text-xs text-zinc-300 font-medium">
                {selectedFile ? selectedFile.name : 'Choose MP4 / MOV / AVI clip'}
              </span>
              <span className="block font-mono text-[10px] text-zinc-500 mt-1">
                {selectedFile
                  ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                  : 'Evaluated at 960px FP16 + Verifier'}
              </span>
              <input
                type="file"
                accept="video/*"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleUpload}
            disabled={!selectedFile || uploading}
            className="w-full py-2.5 bg-white hover:bg-zinc-200 disabled:opacity-40 text-black text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] flex items-center justify-center gap-2 transition-colors"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Processing Video
              </>
            ) : (
              <>
                <Play className="w-4 h-4" /> Run Diagnostic Inference
              </>
            )}
          </button>

          {streamUrl && (
            <button
              type="button"
              onClick={() => {
                setStreamUrl('');
                setFilename('');
              }}
              className="w-full py-2 border border-zinc-800 hover:bg-zinc-900 text-zinc-400 text-xs font-mono uppercase tracking-wider rounded-[2px] flex items-center justify-center gap-1.5"
            >
              <XCircle className="w-3.5 h-3.5" /> Stop Playback
            </button>
          )}

          <div className="border-t border-zinc-800 pt-4 space-y-2 text-[11px] font-mono text-zinc-500">
            <div className="flex justify-between">
              <span>STAGE 1</span>
              <span className="text-zinc-300">YOLO26-s (960px)</span>
            </div>
            <div className="flex justify-between">
              <span>STAGE 2</span>
              <span className="text-zinc-300">EfficientNetV2-B0 3-Class</span>
            </div>
            <div className="flex justify-between">
              <span>DISPATCH</span>
              <span className="text-emerald-400">DISABLED (?diagnostic=true)</span>
            </div>
          </div>
        </div>

        {/* Annotated Output Viewport */}
        <div className="lg:col-span-8 bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              {filename ? `Diagnostic Output // ${filename}` : 'Annotated Frame Stream'}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              NO ALERT ESCALATION
            </span>
          </div>

          <div className="aspect-video bg-black flex items-center justify-center relative">
            {streamUrl ? (
              <img
                src={streamUrl}
                alt="Diagnostic inference stream"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center p-8 max-w-sm">
                <Info className="w-7 h-7 text-zinc-600 mx-auto mb-2" />
                <p className="text-sm text-zinc-400">
                  Select a test recording and start diagnostic inference to inspect live bounding boxes and rejection filtering.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
