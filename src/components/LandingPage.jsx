'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Flame,
  Home,
  MapPin,
  Radio,
  ShieldCheck,
  Utensils,
  Video,
  Wrench,
} from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import AmbientHeroWhispers from '@/components/AmbientHeroWhispers';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/apiFetch';
import { getDashboardPathForRole } from '@/lib/roles';
import { getGithubRepoUrl, isMarketingOnlyMode } from '@/lib/deploymentMode';

const HERO_PILLARS = [
  {
    icon: Camera,
    title: 'Works With Existing Cameras',
    desc: 'Turn USB webcams or IP streams into active protection.',
  },
  {
    icon: Flame,
    title: 'Respects Safe Burn Zones',
    desc: 'Exclude stoves, hearths, and controlled flames easily.',
  },
  {
    icon: Clock,
    title: '30-Second Verification',
    desc: 'Confirm or dismiss alerts before emergency dispatch.',
  },
  {
    icon: MapPin,
    title: 'Direct Responder Routing',
    desc: 'Shares live snapshot proof and exact GPS coordinates.',
  },
];

const HAZARD_FACTS = [
  {
    label: 'Rapid Escalation',
    headline: 'Under 3 minutes to flashover',
    body: 'Modern synthetic furniture, packaging, and electrical insulation ignite and spread dramatically faster than legacy timber—leaving only a narrow window for intervention.',
  },
  {
    label: 'The Silent Risk',
    headline: 'Smoke outpaces visible flame',
    body: 'Toxic smoke fills corridors and damages inventory long before flames cross a room. Catching faint plumes early protects both people and high-value stock.',
  },
  {
    label: 'The Ceiling Blind Spot',
    headline: 'Point alarms wait for heat to climb',
    body: 'In warehouses, loading docks, outdoor yards, or tall lobbies, drafts disperse smoke away from ceiling sensors. Cameras at eye level spot ignition on contact.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Connect Any Property Camera',
    body: 'Enroll your facility address and automatically detect locally connected cameras—or add RTSP network streams—without replacing existing security infrastructure.',
  },
  {
    step: '02',
    title: 'Exclude Routine Flame Areas',
    body: 'Outline cooktops, furnaces, or welding stations directly over your camera preview so expected heat sources stay uninterrupted while surrounding zones stay guarded.',
  },
  {
    step: '03',
    title: 'Review With a 30-Second Window',
    body: 'When sustained fire or smoke appears, your console sounds an immediate visual interrupt with a live snapshot and optional PIN cancel to stop accidental dispatches.',
  },
  {
    step: '04',
    title: 'Automatic Fire Station Dispatch',
    body: 'Uncancelled alerts immediately notify registered WhatsApp and email contacts and deliver exact GPS coordinates, owner details, and camera proof to responders.',
  },
];

const ENVIRONMENTS = [
  {
    icon: Building2,
    title: 'Warehouses & Logistics',
    body: 'High roofs delay ceiling smoke detectors until fires grow critical. Eye-level cameras spot ignition right across open aisles and racking.',
  },
  {
    icon: Utensils,
    title: 'Commercial Kitchens',
    body: 'Draw custom safe zones over cooktops so culinary flare-ups stay uninterrupted while storage rooms and exhaust hoods remain guarded.',
  },
  {
    icon: Wrench,
    title: 'Workshops & Garages',
    body: 'Safeguard electrical panels, battery racks, and material bays after hours with automated WhatsApp and station alerts.',
  },
  {
    icon: Home,
    title: 'Homes & Apartments',
    body: 'Protect living spaces, basements, and parking bays with your existing cameras and a simple PIN to prevent false alarm rollouts.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Do we need to replace our existing CCTV or IP cameras?',
    a: 'No. AgniShakti works with standard USB cameras attached to a workstation as well as network RTSP camera streams. You can auto-detect attached cameras in one click and choose exactly which feeds to monitor.',
  },
  {
    q: 'What happens if a kitchen stove, candle, or welding torch is in frame?',
    a: 'You can draw custom safe burn zones directly over any camera view. Flames inside those marked zones are ignored automatically, while unexpected fire or smoke anywhere else in the room triggers protection.',
  },
  {
    q: 'Can we test recorded footage without alerting the fire department?',
    a: 'Yes. Every owner dashboard includes a dedicated Video Diagnostics mode that processes sample clips privately with zero responder notifications, WhatsApp messages, or emergency dispatches.',
  },
  {
    q: 'How do scheduled Mock Drills work?',
    a: 'When your organization wants to test end-to-end readiness, the Mock Drill panel sends a full escalation to your assigned fire station—visibly stamped as a Mock Drill so dispatchers know immediately it is an exercise.',
  },
  {
    q: 'Who can access the Fire Station Responder console?',
    a: 'Public registration is strictly restricted to property owners. Fire station and responder credentials are created and issued exclusively by system administrators to guarantee dispatch integrity.',
  },
];

export default function LandingPage() {
  const { currentUser } = useAuth();
  const router = useRouter();
  const [dashboardHref, setDashboardHref] = useState(null);
  const [openFaq, setOpenFaq] = useState(0);
  const isMarketing = isMarketingOnlyMode();
  const githubUrl = getGithubRepoUrl();

  useEffect(() => {
    let active = true;
    if (isMarketing || !currentUser?.email) {
      setDashboardHref(null);
      return;
    }
    apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: currentUser.email }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.user?.role) {
          setDashboardHref(getDashboardPathForRole(data.user.role));
        }
      })
      .catch(() => {
        if (active) setDashboardHref(null);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.email]);

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] selection:bg-[#DC2626] selection:text-white">
      {/* Minimal Header — Brand Left, Single Login CTA Right */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandMark href="/" subtitle="Visual Fire Protection" />

          <div className="flex items-center gap-3">
            {isMarketing ? (
              <a
                href={githubUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 bg-[#DC2626] hover:bg-[#B91C1C] px-4 py-2 text-xs font-semibold tracking-wide text-white rounded-[2px] transition-colors"
              >
                Get AgniShakti
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            ) : dashboardHref ? (
              <button
                type="button"
                onClick={() => router.push(dashboardHref)}
                className="inline-flex items-center gap-2 bg-[#DC2626] hover:bg-[#B91C1C] px-4 py-2 text-xs font-semibold tracking-wide text-white rounded-[2px] transition-colors"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <Link
                  href="/setup"
                  className="hidden sm:inline-flex items-center text-xs font-medium text-zinc-300 hover:text-white transition-colors px-2 py-2"
                >
                  Set Up Org
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 border border-zinc-700 hover:border-white bg-[#111114] px-4 py-2 text-xs font-semibold tracking-wide text-white rounded-[2px] transition-colors"
                >
                  Sign In
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero with Background Video + Ambient Fading Whispers + Bottom 4-Pillar Strip */}
      <section className="relative min-h-[calc(100vh-4rem)] flex flex-col justify-between overflow-hidden border-b border-zinc-800">
        {/* Background Video */}
        <div className="pointer-events-none absolute inset-0 z-0">
          <video
            src="/uploads/dashboard_bg.mp4"
            autoPlay
            muted
            loop
            playsInline
            className="h-full w-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#09090B]/70 via-[#09090B]/55 to-[#09090B]" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/90 via-[#09090B]/50 to-transparent" />
        </div>

        {/* Asymmetric Staggered Editorial Whispers emerging from the video */}
        <AmbientHeroWhispers />

        {/* Main Centerpiece Canvas */}
        <div className="relative z-10 mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 pt-24 pb-16 sm:pt-32 sm:pb-20 my-auto">
          <div className="max-w-3xl">
            <h1 className="font-display text-4xl sm:text-6xl lg:text-[68px] font-bold tracking-tight leading-[1.05] text-white">
              Stop Fires Before
              <br />
              They Claim <span className="text-[#DC2626]">Everything.</span>
            </h1>

            {/* Horizontal Split Row: Crisp White Pill CTA + Vertical Hairline + Concise Human Value */}
            <div className="mt-10 flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-8">
              {isMarketing ? (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-between gap-4 rounded-full bg-white hover:bg-zinc-200 pl-6 pr-2.5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors shrink-0 w-fit"
                >
                  <span>Get AgniShakti</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#09090B] text-white">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </a>
              ) : (
                <Link
                  href={dashboardHref || '/login'}
                  className="inline-flex items-center justify-between gap-4 rounded-full bg-white hover:bg-zinc-200 pl-6 pr-2.5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors shrink-0 w-fit"
                >
                  <span>{dashboardHref ? 'Open Your Console' : 'Protect Your Space'}</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#09090B] text-white">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              )}

              <div className="hidden sm:block h-12 w-px bg-zinc-700 shrink-0" />

              <p className="max-w-md text-sm sm:text-base leading-relaxed text-zinc-300">
                Turn your everyday security cameras into an active fire lookout. Detect flames and early smoke in seconds, avoid false alarms, and dispatch responders automatically.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom 4-Column Feature Bar */}
        <div className="relative z-10 border-t border-zinc-800/90 bg-[#09090B]/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {HERO_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-[#111114] text-[#DC2626]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-white">{item.title}</h2>
                      <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: White Editorial Contrast — The Reality of Fire */}
      <section className="bg-white text-[#09090B] border-b border-zinc-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DC2626]">
                The Reality of Fire
              </p>
              <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#09090B] leading-tight">
                By the time a ceiling alarm reacts, minutes are already lost.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-zinc-600">
                Most fire protection relies on smoke rising slowly to a ceiling point sensor or waiting for someone nearby to notice and dial emergency services. When rooms are empty overnight or ceilings are high, that delay turns an isolated spark into total loss.
              </p>
              <p className="mt-4 text-base leading-relaxed text-zinc-600">
                AgniShakti bridges that gap using the security cameras you already own—spotting visual signs of flame and smoke at eye level before heat ever reaches the roof.
              </p>
            </div>

            <div className="lg:col-span-7 border border-zinc-200 divide-y divide-zinc-200 bg-zinc-50/50">
              {HAZARD_FACTS.map((fact) => (
                <div key={fact.label} className="p-7 bg-white">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
                    {fact.label}
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-[#09090B]">{fact.headline}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600">{fact.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Dark Obsidian — How AgniShakti Works */}
      <section className="bg-[#09090B] text-white border-b border-zinc-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DC2626]">
              How It Works
            </p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              From first spark to verified responder dispatch.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-zinc-400">
              Designed to run quietly beside your daily operations—giving property owners clear control while giving fire stations actionable context.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-zinc-800 divide-y md:divide-y-0 md:divide-x divide-zinc-800 bg-[#111114]">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="p-7 flex flex-col justify-between">
                <div>
                  <span className="font-mono text-xs font-semibold text-[#DC2626]">{item.step}</span>
                  <h3 className="mt-4 text-lg font-semibold text-white">{item.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Light Editorial — Built for Both Sides of Safety */}
      <section className="bg-[#F4F4F5] text-[#09090B] border-b border-zinc-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DC2626]">
              Complete Platform
            </p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#09090B]">
              Clear tools for property owners. Actionable context for fire stations.
            </h2>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Owners Card */}
            <div className="bg-white border border-zinc-200 p-8 sm:p-10 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  For Organizations &amp; Property Owners
                </p>
                <h3 className="mt-2 text-2xl font-bold text-[#09090B]">
                  Site Monitoring &amp; Control
                </h3>
                <ul className="mt-6 space-y-3.5 text-sm text-zinc-600">
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Auto-discover attached cameras and toggle live protection per channel anytime.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>See live detection boxes directly on your camera stream to verify coverage visually.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Draw safe burn zones over stoves, kilns, or welding bays in seconds.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Set an alert abort PIN and emergency WhatsApp number per property.</span>
                  </li>
                </ul>
              </div>

              <div className="mt-8 pt-6 border-t border-zinc-200 grid sm:grid-cols-2 gap-4">
                <div className="p-4 bg-zinc-50 border border-zinc-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#09090B]">
                    <Video className="w-4 h-4 text-emerald-600" />
                    Private Video Testing
                  </div>
                  <p className="mt-1 text-xs text-zinc-600">
                    Run recorded clips through your account privately without notifying responders.
                  </p>
                </div>
                <div className="p-4 bg-zinc-50 border border-zinc-200">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#09090B]">
                    <Radio className="w-4 h-4 text-amber-600" />
                    Flagged Mock Drills
                  </div>
                  <p className="mt-1 text-xs text-zinc-600">
                    Test live responder dispatch anytime—clearly labeled as a Mock Drill.
                  </p>
                </div>
              </div>
            </div>

            {/* Responders Card */}
            <div className="bg-[#09090B] text-white border border-zinc-800 p-8 sm:p-10 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#DC2626]">
                  For Fire Stations &amp; Responders
                </p>
                <h3 className="mt-2 text-2xl font-bold text-white">
                  Verified Dispatch Command
                </h3>
                <ul className="mt-6 space-y-3.5 text-sm text-zinc-300">
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Real incidents and scheduled mock drills are clearly separated so crews never confuse an exercise for an active fire.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Inspect the captured camera snapshot, exact property GPS, map route, and owner phone number in one view.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Update response milestones live—Dispatched, En Route, On Scene, Resolved, or False Alarm—with audit notes.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                    <span>Responder accounts are provisioned solely by administrators to keep dispatch channels locked and trusted.</span>
                  </li>
                </ul>
              </div>

              <div className="mt-8 pt-6 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                <span>Provisioned responder credentials sign in via the local portal.</span>
                {isMarketing ? (
                  <a href={githubUrl} target="_blank" rel="noreferrer" className="text-white hover:text-[#DC2626] font-semibold inline-flex items-center gap-1 shrink-0 ml-4">
                    Get AgniShakti <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <Link href="/login" className="text-white hover:text-[#DC2626] font-semibold inline-flex items-center gap-1 shrink-0 ml-4">
                    Sign In <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Built For Real Properties */}
      <section className="bg-[#09090B] text-white border-b border-zinc-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-zinc-800 pb-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DC2626]">
                Where Organizations Deploy
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                Built for spaces where ordinary alarms fall short.
              </h2>
            </div>
            <p className="text-sm text-zinc-400 max-w-md">
              From industrial floor plans to family homes, manage every camera, safe zone, and emergency contact in one quiet dashboard.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {ENVIRONMENTS.map((env) => {
              const Icon = env.icon;
              return (
                <div
                  key={env.title}
                  className="border border-zinc-800 bg-[#111114] p-6 rounded-[2px] flex flex-col justify-between"
                >
                  <div>
                    <div className="w-9 h-9 border border-zinc-700 bg-[#09090B] flex items-center justify-center text-[#DC2626]">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="mt-5 text-base font-semibold text-white">{env.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{env.body}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 6: White Editorial — Decision Maker FAQ */}
      <section className="bg-white text-[#09090B] border-b border-zinc-200">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
          <div className="text-center mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#DC2626]">
              Common Questions
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#09090B]">
              Everything to know before onboarding.
            </h2>
          </div>

          <div className="border border-zinc-200 divide-y divide-zinc-200">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="bg-white">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 hover:bg-zinc-50 transition-colors"
                  >
                    <span className="text-sm sm:text-base font-semibold text-[#09090B]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#DC2626]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-zinc-600">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 7: Final Conversion CTA */}
      <section className="bg-[#111114] border-b border-zinc-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 mb-3">
              <ShieldCheck className="w-4 h-4" />
              Ready in under two minutes
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Put your cameras on watch today.
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              {isMarketing
                ? 'Clone the open-source repository, run the setup script to download dependencies and detection weights, and launch AgniShakti locally in Chrome.'
                : 'Sign in to connect cameras at your property, test footage privately, or access your organization responder console.'}
            </p>
          </div>

          {isMarketing ? (
            <a
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-3 bg-[#DC2626] hover:bg-[#B91C1C] px-7 py-3.5 text-sm font-semibold text-white rounded-[2px] transition-colors shrink-0"
            >
              <span>Get AgniShakti on GitHub</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          ) : (
            <Link
              href={dashboardHref || '/login'}
              className="inline-flex items-center gap-3 bg-[#DC2626] hover:bg-[#B91C1C] px-7 py-3.5 text-sm font-semibold text-white rounded-[2px] transition-colors shrink-0"
            >
              <span>{dashboardHref ? 'Go to Dashboard' : 'Sign In / Set Up Org'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </section>

      {/* Minimal Product Footer */}
      <footer className="bg-[#09090B] py-10">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-start sm:items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <BrandMark href="/" subtitle="Visual Fire Protection" />
          <div className="flex items-center gap-6 text-xs text-zinc-500">
            {isMarketing ? (
              <a href={githubUrl} target="_blank" rel="noreferrer" className="hover:text-white transition-colors">
                GitHub
              </a>
            ) : (
              <>
                <Link href="/setup" className="hover:text-white transition-colors">
                  Set Up Org
                </Link>
                <Link href="/login" className="hover:text-white transition-colors">
                  Sign In
                </Link>
              </>
            )}
            <a
              href="https://github.com/Frostyanand"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors"
            >
              Built by Frostyanand
            </a>
            <span>&copy; {new Date().getFullYear()} AgniShakti</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
