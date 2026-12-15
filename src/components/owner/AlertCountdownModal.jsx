'use client';

import React, { useState } from 'react';
import { AlertTriangle, Lock, ShieldAlert, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiFetch } from '@/lib/apiFetch';

/**
 * AlertCountdownModal — Urgent 30-second Owner Interrupt before Fire Station dispatch
 */
export default function AlertCountdownModal({
  alert,
  countdown,
  houseAddress,
  hasMonitorPassword,
  onCancelConfirmed,
}) {
  const [passwordInput, setPasswordInput] = useState('');
  const [verifying, setVerifying] = useState(false);

  if (!alert) return null;

  const isMock = Boolean(alert.isMockDrill);

  const handleAbort = async (e) => {
    e?.preventDefault();
    if (hasMonitorPassword && alert.houseId) {
      if (!passwordInput.trim()) {
        toast.error('Enter your property abort password to cancel.');
        return;
      }
      setVerifying(true);
      try {
        const res = await apiFetch('/api/houses/verify-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            houseId: alert.houseId,
            password: passwordInput,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          toast.error('Incorrect abort password.');
          setVerifying(false);
          return;
        }
      } catch {
        toast.error('Password check failed.');
        setVerifying(false);
        return;
      }
    }

    setVerifying(false);
    setPasswordInput('');
    onCancelConfirmed();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
      <div
        className={`w-full max-w-lg bg-[#111114] border-2 rounded-[2px] overflow-hidden ${
          isMock ? 'border-amber-500' : 'border-red-600'
        }`}
      >
        {/* Top Critical Header */}
        <div
          className={`px-6 py-4 flex items-center justify-between ${
            isMock ? 'bg-amber-600 text-black' : 'bg-red-600 text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isMock ? (
              <ShieldAlert className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
            <span className="font-mono text-xs font-bold uppercase tracking-widest">
              {isMock ? 'MOCK DRILL COUNTDOWN' : 'CONFIRMED FIRE HAZARD DETECTED'}
            </span>
          </div>

          <span className="font-mono text-xl font-bold tabular-nums">
            {String(countdown).padStart(2, '0')}s
          </span>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                Location &amp; Channel
              </p>
              <p className="text-sm font-medium text-white mt-0.5">
                {houseAddress || alert.houseId}
              </p>
              <p className="font-mono text-xs text-zinc-400 mt-0.5">
                Class: {String(alert.detectionData?.className || 'hazard').toUpperCase()} &bull; Conf:{' '}
                {Math.round(Number(alert.detectionData?.confidence || 0) * 100)}%
              </p>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-1 border border-zinc-800 bg-[#09090B] text-zinc-300">
              {alert.status}
            </span>
          </div>

          {alert.imageUrl && (
            <div className="border border-zinc-800 bg-black aspect-video overflow-hidden">
              <img
                src={alert.imageUrl}
                alt="Detected hazard frame"
                className="w-full h-full object-contain"
              />
            </div>
          )}

          {/* Progress Bar */}
          <div className="w-full h-1.5 bg-zinc-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-1000 linear ${
                isMock ? 'bg-amber-500' : 'bg-red-600'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, (countdown / 30) * 100))}%` }}
            />
          </div>

          <p className="text-xs text-zinc-400">
            Emergency services and registered WhatsApp/email contacts will be dispatched automatically when the timer reaches zero.
          </p>

          <form onSubmit={handleAbort} className="space-y-3">
            {hasMonitorPassword && (
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter property abort password"
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white rounded-[2px]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full py-3 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black text-xs font-mono uppercase tracking-wider font-bold rounded-[2px] flex items-center justify-center gap-2 transition-colors"
            >
              <XCircle className="w-4 h-4" />
              {verifying ? 'Verifying Override...' : 'Abort Dispatch (False Alarm)'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
