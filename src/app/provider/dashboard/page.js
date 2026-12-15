'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Flame,
  LogOut,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';
import ResponderLocationTracker from '@/components/ResponderLocationTracker';

const RESPONSE_STATUSES = [
  { id: 'DISPATCHED', label: 'Dispatched', tone: 'border-red-800 bg-red-950/40 text-red-400' },
  { id: 'EN_ROUTE', label: 'En Route', tone: 'border-amber-800 bg-amber-950/40 text-amber-400' },
  { id: 'ON_SCENE', label: 'On Scene', tone: 'border-orange-800 bg-orange-950/40 text-orange-400' },
  { id: 'RESOLVED', label: 'Resolved', tone: 'border-emerald-800 bg-emerald-950/40 text-emerald-400' },
  { id: 'FALSE_ALARM', label: 'False Alarm', tone: 'border-zinc-700 bg-zinc-900 text-zinc-300' },
];

function getTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts === 'string' || typeof ts === 'number') return new Date(ts).getTime() || 0;
  if (ts._seconds) return ts._seconds * 1000;
  if (ts.seconds) return ts.seconds * 1000;
  return 0;
}

function formatTimestamp(ts) {
  const ms = getTimestampMs(ts);
  if (!ms) return 'Unknown time';
  return new Date(ms).toLocaleString();
}

export default function ProviderDashboardPage() {
  const { currentUser, loading: authLoading, signOutUser } = useAuth();
  const router = useRouter();

  const [userProfile, setUserProfile] = useState(null);
  const [houses, setHouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [viewFilter, setViewFilter] = useState('ALL'); // 'ALL' | 'REAL' | 'DRILL' | 'SITES'
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);
  const [responderNotes, setResponderNotes] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchDashboard = useCallback(async (email, showSpin = false) => {
    if (!email) return;
    if (showSpin) setRefreshing(true);
    try {
      const res = await fetch(`/api/provider/dashboard?providerEmail=${encodeURIComponent(email)}`);
      if (!res.ok) return;
      const data = await res.json();
      setHouses(data.dashboard || []);
    } catch {
      // Silent retry next cycle
    } finally {
      if (showSpin) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      router.replace('/login');
      return;
    }

    let mounted = true;
    const init = async () => {
      try {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: currentUser.email }),
        });

        if (loginRes.status === 404 || !loginRes.ok) {
          router.replace('/login');
          return;
        }
        const loginData = await loginRes.json();
        const user = loginData.user;
        const role = normalizeRole(user?.role);
        if (!user || role !== 'provider') {
          router.replace(getDashboardPathForRole(role));
          return;
        }

        if (mounted) setUserProfile(user);
        await fetchDashboard(currentUser.email);
      } catch {
        if (mounted) toast.error('Failed to load Responder Command.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    init();
    const timer = setInterval(() => {
      if (currentUser?.email) fetchDashboard(currentUser.email);
    }, 6000);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [authLoading, currentUser, router, fetchDashboard]);

  // Flatten incidents across all assigned sites cleanly
  const allIncidents = useMemo(() => {
    const rows = [];
    houses.forEach((house) => {
      (house.activeAlerts || []).forEach((al) => {
        rows.push({
          ...al,
          houseAddress: house.address,
          houseCoords: house.coords,
          ownerName: house.ownerName,
          ownerEmail: house.ownerEmail,
          ownerWhatsapp: house.ownerWhatsapp,
          effectiveStatus: al.responderStatus || al.status,
          sortMs: getTimestampMs(al.createdAt),
        });
      });
    });
    return rows.sort((a, b) => b.sortMs - a.sortMs);
  }, [houses]);

  const filteredIncidents = useMemo(() => {
    return allIncidents.filter((item) => {
      if (viewFilter === 'REAL' && item.isMockDrill) return false;
      if (viewFilter === 'DRILL' && !item.isMockDrill) return false;
      if (statusFilter !== 'ALL' && item.effectiveStatus !== statusFilter) return false;
      return true;
    });
  }, [allIncidents, viewFilter, statusFilter]);

  const selectedIncident = useMemo(() => {
    if (filteredIncidents.length === 0) return null;
    return (
      filteredIncidents.find((i) => i.alertId === selectedIncidentId) ||
      filteredIncidents[0]
    );
  }, [filteredIncidents, selectedIncidentId]);

  useEffect(() => {
    if (selectedIncident) {
      setResponderNotes(selectedIncident.responderNotes || '');
    }
  }, [selectedIncident?.alertId]);

  const metrics = useMemo(() => {
    const activeReal = allIncidents.filter(
      (i) => !i.isMockDrill && !['RESOLVED', 'FALSE_ALARM'].includes(i.effectiveStatus)
    ).length;
    const activeDrills = allIncidents.filter(
      (i) => i.isMockDrill && !['RESOLVED', 'FALSE_ALARM'].includes(i.effectiveStatus)
    ).length;
    const closedCount = allIncidents.filter((i) =>
      ['RESOLVED', 'FALSE_ALARM'].includes(i.effectiveStatus)
    ).length;
    return { activeReal, activeDrills, closedCount, totalSites: houses.length };
  }, [allIncidents, houses.length]);

  const handleUpdateStatus = async (status) => {
    if (!selectedIncident) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch('/api/alerts/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alertId: selectedIncident.alertId,
          status,
          notes: responderNotes.trim(),
          updatedBy: currentUser?.email || 'responder',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      toast.success(`Incident marked ${status.replace('_', ' ')}`);
      await fetchDashboard(currentUser.email);
    } catch (err) {
      toast.error(err?.message || 'Status update failed');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeleteIncident = async (alertId) => {
    if (!window.confirm('Archive and delete this incident record permanently?')) return;
    try {
      const res = await fetch('/api/alerts/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
      if (!res.ok) throw new Error('Delete failed');
      toast.success('Incident record removed.');
      setSelectedIncidentId(null);
      await fetchDashboard(currentUser.email);
    } catch (err) {
      toast.error(err?.message || 'Failed to delete record');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    router.replace('/login');
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-zinc-700 border-t-red-600 rounded-full animate-spin" />
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          Initializing Fire Command Console
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col">
      {/* Top Station Bar */}
      <header className="h-16 px-6 border-b border-zinc-800 bg-[#111114] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="inline-flex items-center gap-2.5 text-white">
            <BrandMark size={24} />
            <span className="font-mono text-xs font-semibold tracking-widest uppercase">
              AgniShakti
            </span>
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="font-mono text-xs uppercase tracking-wider text-red-500 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> Fire Command Console
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline font-mono text-xs text-zinc-400">
            {userProfile?.name || currentUser?.email}
          </span>
          <button
            type="button"
            onClick={() => fetchDashboard(currentUser.email, true)}
            className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-mono uppercase tracking-wider text-zinc-200 rounded-[2px] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-3 py-1.5 border border-zinc-800 hover:border-red-800 text-xs font-mono uppercase tracking-wider text-zinc-400 hover:text-red-400 rounded-[2px] flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </header>

      <main className="p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 flex-1">
        {/* Live GPS Beacon Strip */}
        <ResponderLocationTracker
          responderId={userProfile?.assignedStationId || userProfile?.userId || currentUser?.uid}
          responderEmail={currentUser?.email}
        />

        {/* Operational Telemetry Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800 bg-[#111114]">
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Active Real Incidents
            </p>
            <p className={`mt-1 font-mono text-2xl font-bold ${metrics.activeReal > 0 ? 'text-red-500' : 'text-white'}`}>
              {metrics.activeReal}
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Active Mock Drills
            </p>
            <p className={`mt-1 font-mono text-2xl font-bold ${metrics.activeDrills > 0 ? 'text-amber-400' : 'text-white'}`}>
              {metrics.activeDrills}
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Assigned Properties
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">{metrics.totalSites}</p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Closed / Resolved
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">{metrics.closedCount}</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex flex-wrap border border-zinc-800 bg-[#111114]">
            {[
              { id: 'ALL', label: `All Queue (${allIncidents.length})` },
              { id: 'REAL', label: 'Real Incidents' },
              { id: 'DRILL', label: 'Mock Drills' },
              { id: 'SITES', label: `Protected Sites (${houses.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewFilter(tab.id)}
                className={`px-4 py-2 text-xs font-mono uppercase tracking-wider transition-colors ${
                  viewFilter === tab.id
                    ? 'bg-white text-black font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {viewFilter !== 'SITES' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#111114] border border-zinc-800 px-3 py-2 text-xs font-mono text-white rounded-[2px] outline-none"
            >
              <option value="ALL">All Statuses</option>
              {RESPONSE_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Sites Directory View vs Split Incident Inspector */}
        {viewFilter === 'SITES' ? (
          houses.length === 0 ? (
            <div className="border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
              No properties currently assigned to your station radius.
            </div>
          ) : (
            <div className="border border-zinc-800 divide-y divide-zinc-800 bg-[#111114]">
              {houses.map((house) => (
                <div
                  key={house.houseId}
                  className="p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-zinc-500" />
                      <h3 className="text-sm font-medium text-white">{house.address}</h3>
                    </div>
                    <p className="font-mono text-xs text-zinc-500 mt-1">
                      Owner: {house.ownerName} ({house.ownerEmail}) &bull; GPS:{' '}
                      {house.coords?.lat?.toFixed(5)}, {house.coords?.lng?.toFixed(5)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {house.ownerWhatsapp && (
                      <span className="font-mono text-xs text-zinc-300 border border-zinc-800 px-2.5 py-1 bg-[#09090B]">
                        {house.ownerWhatsapp}
                      </span>
                    )}
                    <span className="font-mono text-xs text-zinc-400">
                      {(house.activeAlerts || []).length} alerts
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredIncidents.length === 0 ? (
          <div className="border border-zinc-800 bg-[#111114] p-12 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <h2 className="text-base font-medium text-white">No Matching Incidents in Queue</h2>
            <p className="text-xs text-zinc-500 mt-1">
              Confirmed hazards and site mock drills appear here automatically every 6 seconds.
            </p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left Incident Queue */}
            <div className="lg:col-span-5 border border-zinc-800 divide-y divide-zinc-800 bg-[#111114]">
              {filteredIncidents.map((inc) => {
                const isSelected = selectedIncident?.alertId === inc.alertId;
                return (
                  <button
                    key={inc.alertId}
                    type="button"
                    onClick={() => setSelectedIncidentId(inc.alertId)}
                    className={`w-full text-left p-4 transition-colors block ${
                      isSelected ? 'bg-zinc-900 border-l-2 border-l-red-600' : 'hover:bg-zinc-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border inline-flex items-center gap-1 ${
                          inc.isMockDrill
                            ? 'border-amber-800 bg-amber-950/40 text-amber-400'
                            : 'border-red-900 bg-red-950/40 text-red-400'
                        }`}
                      >
                        {inc.isMockDrill ? <Radio className="w-3 h-3" /> : <Flame className="w-3 h-3" />}
                        {inc.isMockDrill ? 'MOCK DRILL' : 'REAL INCIDENT'}
                      </span>

                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-300 border border-zinc-800 px-1.5 py-0.5 bg-[#09090B]">
                        {inc.effectiveStatus}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-white mt-2 truncate">
                      {inc.houseAddress}
                    </p>
                    <p className="font-mono text-[11px] text-zinc-500 mt-1">
                      {String(inc.detectionData?.className || 'hazard').toUpperCase()} &bull; Conf{' '}
                      {Math.round(Number(inc.detectionData?.confidence || 0) * 100)}% &bull;{' '}
                      {formatTimestamp(inc.createdAt)}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right Detail Inspector */}
            {selectedIncident && (
              <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
                <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border ${
                          selectedIncident.isMockDrill
                            ? 'border-amber-700 bg-amber-950/50 text-amber-300'
                            : 'border-red-700 bg-red-950/50 text-red-300'
                        }`}
                      >
                        {selectedIncident.isMockDrill ? 'MOCK DRILL' : 'REAL INCIDENT'}
                      </span>
                      <span className="font-mono text-xs text-zinc-500">
                        ID: {selectedIncident.alertId.slice(0, 12)}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-white mt-1">
                      {selectedIncident.houseAddress}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteIncident(selectedIncident.alertId)}
                    className="p-2 border border-zinc-800 hover:border-red-800 text-zinc-400 hover:text-red-400 rounded-[2px]"
                    title="Archive / Delete Incident"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 space-y-6">
                  {/* Visual Evidence Frame */}
                  {selectedIncident.imageUrl ? (
                    <div className="border border-zinc-800 bg-black aspect-video overflow-hidden relative">
                      <img
                        src={selectedIncident.imageUrl}
                        alt="Incident evidence frame"
                        className="w-full h-full object-contain"
                      />
                      <div className="absolute bottom-2 left-2 px-2 py-1 bg-black/85 border border-zinc-800 font-mono text-[10px] text-zinc-200">
                        CLASS: {String(selectedIncident.detectionData?.className || 'hazard').toUpperCase()} &bull;
                        CONF: {Math.round(Number(selectedIncident.detectionData?.confidence || 0) * 100)}%
                      </div>
                    </div>
                  ) : (
                    <div className="border border-zinc-800 bg-[#09090B] py-10 text-center font-mono text-xs text-zinc-500">
                      {selectedIncident.isMockDrill
                        ? 'SIMULATED MOCK DRILL — NO CAMERA SNAPSHOT ATTACHED'
                        : 'SNAPSHOT PENDING OR UNAVAILABLE'}
                    </div>
                  )}

                  {/* GPS + Owner Info Grid */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="p-4 border border-zinc-800 bg-[#09090B] space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Site Coordinates &amp; Navigation
                      </p>
                      <p className="font-mono text-sm text-white flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-red-500" />
                        {selectedIncident.houseCoords?.lat?.toFixed(6)},{' '}
                        {selectedIncident.houseCoords?.lng?.toFixed(6)}
                      </p>
                      {selectedIncident.houseCoords?.lat && (
                        <a
                          href={`https://maps.google.com/?q=${selectedIncident.houseCoords.lat},${selectedIncident.houseCoords.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-mono text-red-400 hover:text-red-300"
                        >
                          Open Google Maps Route <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="p-4 border border-zinc-800 bg-[#09090B] space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Site Contact &amp; Owner
                      </p>
                      <p className="text-sm text-white flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-zinc-400" />
                        {selectedIncident.ownerName || selectedIncident.ownerEmail}
                      </p>
                      <p className="font-mono text-xs text-zinc-400 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-zinc-500" />
                        {selectedIncident.ownerWhatsapp || 'No WhatsApp listed'}
                      </p>
                    </div>
                  </div>

                  {/* Response Status Matrix */}
                  <div className="border-t border-zinc-800 pt-5 space-y-3">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                      Update Incident Response Status
                    </p>

                    <input
                      type="text"
                      value={responderNotes}
                      onChange={(e) => setResponderNotes(e.target.value)}
                      placeholder="Dispatch unit ID or internal field notes (optional)"
                      className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-xs text-white rounded-[2px]"
                    />

                    <div className="flex flex-wrap gap-2">
                      {RESPONSE_STATUSES.map((st) => {
                        const isActive = selectedIncident.effectiveStatus === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => handleUpdateStatus(st.id)}
                            className={`px-3 py-2 text-xs font-mono uppercase tracking-wider border rounded-[2px] transition-colors ${
                              isActive
                                ? `${st.tone} ring-1 ring-white/40 font-semibold`
                                : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:text-white hover:border-zinc-600'
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Audit Trail */}
                  {Array.isArray(selectedIncident.statusHistory) &&
                    selectedIncident.statusHistory.length > 0 && (
                      <div className="border-t border-zinc-800 pt-4">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                          Response Audit Trail
                        </p>
                        <div className="space-y-1.5 font-mono text-[11px]">
                          {selectedIncident.statusHistory.map((h, idx) => (
                            <div
                              key={idx}
                              className="flex flex-wrap items-center justify-between gap-2 text-zinc-400"
                            >
                              <span>
                                <strong className="text-zinc-200">{h.status}</strong> by {h.updatedBy}
                                {h.notes ? ` — "${h.notes}"` : ''}
                              </span>
                              <span className="text-zinc-600">{formatTimestamp(h.timestamp)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
