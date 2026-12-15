'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const WHISPER_LINES = [
  'An unattended spark can double in size every thirty seconds.',
  'Your existing cameras already see the room. We teach them to watch.',
  'Seconds saved at ignition decide whether you lose a corner or a building.',
  'Ceiling smoke alarms wait for heat to rise. Line-of-sight vision does not.',
  'Mark cooktops, hearths, and welding bays as safe zones in two clicks.',
  'Smoke travels faster than flame—and causes most structural damage.',
  'Every alert pauses for 30 seconds so you can stop false dispatches first.',
  'High-ceiling warehouses delay conventional smoke sensors by critical minutes.',
  'Fire safety is quiet until the single evening it matters most.',
  'Test any recorded video privately without ever notifying responders.',
  'Electrical faults and kitchen flare-ups remain the leading ignition sources.',
  'Nearest fire stations receive snapshot proof and exact GPS automatically.',
  'Run flagged mock drills to verify team readiness without false panic.',
  'Detection without context creates noise. Visual proof creates action.',
  'No proprietary cameras. No hardware lock-in. Just smarter watchfulness.',
  'Modern synthetic materials reach flashover up to four times faster than timber.',
  'Built for warehouses, commercial kitchens, workshops, and family homes.',
  'The cheapest fire to extinguish is the one spotted in its first five seconds.',
  'Direct WhatsApp updates keep property owners informed wherever they are.',
  'Calm verification beats noisy panic—every single time.',
  'Outdoor yards and loading docks leave point heat sensors blind to wind drift.',
  'Clear separation between real emergencies and scheduled safety exercises.',
  'When every second counts, responders deserve photos and coordinates—not guesswork.',
  'Protection that runs quietly alongside the security feeds you already trust.',
];

// Varied asymmetric positions across the right-side hero video canvas
const ROAMING_POSITIONS = [
  'top-10 right-8 max-w-xs text-right',
  'top-24 right-28 max-w-[280px] text-left',
  'top-44 right-6 max-w-xs text-right',
  'top-56 right-36 max-w-[270px] text-left',
  'top-72 right-12 max-w-xs text-right',
  'top-16 right-48 max-w-[260px] text-left',
  'top-64 right-24 max-w-[290px] text-right',
  'top-36 right-16 max-w-[270px] text-left',
];

function pickDifferentIndex(length, excludeSet) {
  const candidates = [];
  for (let i = 0; i < length; i += 1) {
    if (!excludeSet.has(i)) candidates.push(i);
  }
  if (candidates.length === 0) return Math.floor(Math.random() * length);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export default function AmbientHeroWhispers() {
  const [slots, setSlots] = useState([
    { lineIdx: 0, posIdx: 0, key: 'w0-0' },
    { lineIdx: 3, posIdx: 4, key: 'w1-0' },
  ]);
  const counterRef = useRef(1);

  useEffect(() => {
    let activeSlot = 0;

    // Alternating single-slot updates keep both whispers strictly 180° out of phase:
    // each line lingers ~11s while only one slot transitions every 5.5s.
    const interval = setInterval(() => {
      const slotToUpdate = activeSlot;
      activeSlot = activeSlot === 0 ? 1 : 0;

      setSlots((prev) => {
        const usedLines = new Set(prev.map((s) => s.lineIdx));
        const usedPositions = new Set(prev.map((s) => s.posIdx));
        const nextLineIdx = pickDifferentIndex(WHISPER_LINES.length, usedLines);
        const nextPosIdx = pickDifferentIndex(ROAMING_POSITIONS.length, usedPositions);
        counterRef.current += 1;

        const next = [...prev];
        next[slotToUpdate] = {
          lineIdx: nextLineIdx,
          posIdx: nextPosIdx,
          key: `w${slotToUpdate}-${counterRef.current}`,
        };
        return next;
      });
    }, 5500);

    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className="pointer-events-none hidden lg:block absolute inset-y-0 right-0 w-[44%] z-10 overflow-hidden"
      aria-hidden="true"
    >
      {slots.map((slot, slotIndex) => (
        <AnimatePresence key={slotIndex} mode="wait">
          <motion.p
            key={slot.key}
            initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
            animate={{ opacity: 0.78, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(6px)' }}
            transition={{ duration: 2.0, ease: 'easeInOut' }}
            className={`absolute text-sm leading-relaxed text-zinc-300/90 font-normal ${ROAMING_POSITIONS[slot.posIdx]}`}
          >
            {WHISPER_LINES[slot.lineIdx]}
          </motion.p>
        </AnimatePresence>
      ))}
    </div>
  );
}
