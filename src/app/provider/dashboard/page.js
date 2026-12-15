'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  LogOut,
  MapPin,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/apiFetch';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';
import IncidentMap from '@/components/IncidentMap';

const RESPONSE_STATUSES = [
  { id: 'DISPATCHED', label: 'Dispatched', dot: 'bg-red-500', activeClass: 'border-red-500/70 bg-red-500/10 text-red-400' },
  { id: 'EN_ROUTE', label: 'En Route', dot: 'bg-amber-400', activeClass: 'border-amber-500/70 bg-amber-500/10 text-amber-300' },
  { id: 'ON_SCENE', label: 'On Scene', dot: 'bg-orange-400', activeClass: 'border-orange-500/70 bg-orange-500/10 text-orange-300' },
  { id: 'RESOLVED', label: 'Resolved', dot: 'bg-emerald-500', activeClass: 'border-emerald-500/70 bg-emerald-500/10 text-emerald-400' },
  { id: 'FALSE_ALARM', label: 'False Alarm', dot: 'bg-zinc-400', activeClass: 'border-zinc-500 bg-zinc-800 text-zinc-200' },
];

const STATUS_LABEL_MAP = Object.fromEntries(RESPONSE_STATUSES.map((s) => [s.id, s.label]));

function getTimestampMs(ts) {
  if (!ts) return 0;
  if (typeof ts === 'string' || typeof ts === 'number') return new Date(ts).getTime() || 0;
  if (ts._seconds) return ts._seconds * 1000;
  if (ts.seconds) return ts.seconds * 1000;
  return 0;
}

function formatRelativeTime(ms) {
  if (!ms) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatExactTime(ts) {
  const ms = getTimestampMs(ts);
  if (!ms) return 'Unknown time';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatHazardName(className) {
  const clean = String(className || 'hazard').trim().toLowerCase();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export default function ProviderDashboardPage() {
  const { currentUser, loading: authLoading, signOutUser } = useAuth();
  const router = useRouter();

  const [userProfile, setUserProfile] = useState(null);
  const [houses, setHouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [activeNav, setActiveNav] = useState('queue'); // 'queue' | 'drills' | 'sites'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'OPEN' | 'RESOLVED' | 'FALSE_ALARM'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);
  const [responderNotes, setResponderNotes] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Unit GPS beacon state (compact sidebar integration)
  const [gpsActive, setGpsActive] = useState(false);
  const [unitCoords, setUnitCoords] = useState(null);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const watchIdRef = useRef(null);
  const heartbeatTimerRef = useRef(null);
  const latestCoordsRef = useRef(null);

  const fetchDashboard = useCallback(async (email, showSpin = false) => {
    if (!email) return;
    if (showSpin) setRefreshing(true);
    try {
      const res = await apiFetch(`/api/provider/dashboard?providerEmail=${encodeURIComponent(email)}`);
      if (!res.ok) return;
      const data = await res.json();
      setHouses(data.dashboard || []);
    } catch {
      // Silent retry next poll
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
        const loginRes = await apiFetch('/api/auth/login', {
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
        if (mounted) toast.error('Unable to load responder workspace.');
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

  const sendHeartbeat = useCallback(
    async (coords, status) => {
      if (!currentUser?.email) return;
      try {
        await apiFetch('/api/responder/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            responderId: userProfile?.assignedStationId || userProfile?.userId || currentUser.uid,
            responderEmail: currentUser.email,
            location: coords
              ? { latitude: coords.lat, longitude: coords.lng, accuracy: coords.accuracy }
              : undefined,
            status,
          }),
        });
      } catch {
        // Non-fatal background heartbeat
      }
    },
    [currentUser, userProfile]
  );

  const stopGpsBeacon = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    setGpsActive(false);
    sendHeartbeat(null, 'OFFLINE');
  }, [sendHeartbeat]);

  const startGpsBeacon = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError('Browser GPS unavailable');
      return;
    }
    setGpsError('');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        latestCoordsRef.current = next;
        setUnitCoords({ lat: next.lat, lng: next.lng });
        setGpsAccuracy(Math.round(pos.coords.accuracy || 0));
        setGpsActive(true);
        setGpsError('');
        sendHeartbeat(next, 'ONLINE');
      },
      (err) => {
        setGpsActive(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('GPS permission denied');
        } else {
          setGpsError('GPS signal unavailable');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    heartbeatTimerRef.current = setInterval(() => {
      if (latestCoordsRef.current) {
        sendHeartbeat(latestCoordsRef.current, 'ONLINE');
      }
    }, 10000);
  }, [sendHeartbeat]);

  useEffect(() => {
    if (!loading && userProfile) {
      startGpsBeacon();
    }
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
      }
    };
  }, [loading, userProfile, startGpsBeacon]);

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
          effectiveStatus: al.responderStatus || al.status || 'DISPATCHED',
          sortMs: getTimestampMs(al.createdAt),
        });
      });
    });
    return rows.sort((a, b) => b.sortMs - a.sortMs);
  }, [houses]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allIncidents.filter((item) => {
      if (activeNav === 'queue' && item.isMockDrill) return false;
      if (activeNav === 'drills' && !item.isMockDrill) return false;

      if (statusFilter === 'OPEN' && ['RESOLVED', 'FALSE_ALARM'].includes(item.effectiveStatus)) {
        return false;
      }
      if (statusFilter === 'RESOLVED' && item.effectiveStatus !== 'RESOLVED') return false;
      if (statusFilter === 'FALSE_ALARM' && item.effectiveStatus !== 'FALSE_ALARM') return false;

      if (q) {
        const hay = `${item.houseAddress || ''} ${item.ownerName || ''} ${item.ownerEmail || ''} ${
          item.detectionData?.className || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allIncidents, activeNav, statusFilter, searchQuery]);

  const selectedIncident = useMemo(() => {
    if (filteredIncidents.length === 0) return null;
    return filteredIncidents.find((i) => i.alertId === selectedIncidentId) || filteredIncidents[0];
  }, [filteredIncidents, selectedIncidentId]);

  useEffect(() => {
    if (selectedIncident) {
      setResponderNotes(selectedIncident.responderNotes || '');
    }
  }, [selectedIncident?.alertId, selectedIncident]);

  const counts = useMemo(() => {
    const realAll = allIncidents.filter((i) => !i.isMockDrill);
    const realOpen = realAll.filter((i) => !['RESOLVED', 'FALSE_ALARM'].includes(i.effectiveStatus));
    const drillsAll = allIncidents.filter((i) => i.isMockDrill);
    const drillsOpen = drillsAll.filter((i) => !['RESOLVED', 'FALSE_ALARM'].includes(i.effectiveStatus));
    return {
      realTotal: realAll.length,
      realOpen: realOpen.length,
      drillsTotal: drillsAll.length,
      drillsOpen: drillsOpen.length,
      sitesTotal: houses.length,
    };
  }, [allIncidents, houses.length]);

  const handleUpdateStatus = async (status) => {
    if (!selectedIncident) return;
    setUpdatingStatus(true);
    try {
      const res = await apiFetch('/api/alerts/status', {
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
      toast.success(`Marked as ${STATUS_LABEL_MAP[status] || status}`);
      await fetchDashboard(currentUser.email);
    } catch (err) {
      toast.error(err?.message || 'Status update failed');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeleteIncident = async (alertId) => {
    if (!window.confirm('Remove this incident record permanently?')) return;
    try {
      const res = await apiFetch('/api/alerts/delete', {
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
    stopGpsBeacon();
    await signOutUser();
    router.replace('/login');
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-7 h-7 border-2 border-zinc-800 border-t-red-600 rounded-full animate-spin" />
        <p className="text-xs text-zinc-400">Loading dispatch console...</p>
      </div>
    );
  }

  const navItems = [
    {
      id: 'queue',
      label: 'Incident Queue',
      icon: Flame,
      count: counts.realOpen > 0 ? counts.realOpen : counts.realTotal,
      urgent: counts.realOpen > 0,
    },
    {
      id: 'drills',
      label: 'Mock Drills',
      icon: Radio,
      count: counts.drillsOpen > 0 ? counts.drillsOpen : counts.drillsTotal,
      urgent: false,
    },
    {
      id: 'sites',
      label: 'Protected Sites',
      icon: Building2,
      count: counts.sitesTotal,
      urgent: false,
    },
  ];

  const headerTitle =
    activeNav === 'queue'
      ? 'Incident Queue'
      : activeNav === 'drills'
        ? 'Mock Drills'
        : 'Protected Sites';

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col lg:flex-row">
      {/* Left Navigation Sidebar */}
      <aside className="lg:w-64 lg:min-h-screen bg-[#0D0D10] border-b lg:border-b-0 lg:border-r border-zinc-800/80 flex flex-col justify-between shrink-0">
        <div>
          <div className="h-14 px-5 border-b border-zinc-800/80 flex items-center">
            <BrandMark href="/" />
          </div>

          {/* Responder Unit Identity & Compact GPS Beacon */}
          <div className="px-4 py-4 border-b border-zinc-800/80 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-[4px] bg-red-950/40 border border-red-900/60 flex items-center justify-center shrink-0 text-red-500">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {userProfile?.unitName || userProfile?.name || 'Response Unit'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {userProfile?.orgName || 'Fire & Safety Dispatch'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    gpsActive ? 'bg-emerald-500' : 'bg-zinc-600'
                  }`}
                />
                <span className="text-zinc-400 truncate">
                  {gpsActive
                    ? `Unit GPS live${gpsAccuracy ? ` (±${gpsAccuracy}m)` : ''}`
                    : gpsError || 'Unit GPS paused'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => (gpsActive ? stopGpsBeacon() : startGpsBeacon())}
                className="text-xs font-medium text-zinc-300 hover:text-white shrink-0"
              >
                {gpsActive ? 'Pause' : 'Enable'}
              </button>
            </div>
          </div>

          {/* Navigation */}
          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setSelectedIncidentId(null);
                  }}
                  className={`flex items-center justify-between gap-3 px-3 py-2 text-sm rounded-[4px] whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-zinc-900 text-white font-medium'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${active ? 'text-red-500' : 'text-zinc-500'}`} />
                    {item.label}
                  </span>
                  <span
                    className={`text-xs tabular-nums ${
                      item.urgent ? 'text-red-400 font-semibold' : 'text-zinc-500'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Responder Account Footer */}
        <div className="hidden lg:flex items-center justify-between gap-2 p-4 border-t border-zinc-800/80 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-zinc-200 truncate">{userProfile?.name || 'Responder'}</p>
            <p className="text-zinc-500 truncate">{currentUser?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-900 rounded-[4px] transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header */}
        <header className="h-14 px-6 lg:px-8 border-b border-zinc-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-sm font-semibold text-white">{headerTitle}</h1>
            <span className="hidden sm:inline text-zinc-700">&bull;</span>
            <span className="hidden sm:inline text-xs text-zinc-400">
              {counts.realOpen > 0
                ? `${counts.realOpen} active incident${counts.realOpen > 1 ? 's' : ''} requiring attention`
                : 'No active real incidents'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchDashboard(currentUser.email, true)}
              className="px-3 py-1.5 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900 text-xs font-medium text-zinc-300 rounded-[4px] inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="lg:hidden px-3 py-1.5 border border-zinc-800 text-xs text-zinc-400 hover:text-white rounded-[4px]"
            >
              Sign out
            </button>
          </div>
        </header>

        {/* Workspace Body */}
        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          {activeNav === 'sites' ? (
            houses.length === 0 ? (
              <div className="border border-zinc-800 bg-[#111114] rounded-[4px] p-12 text-center">
                <Building2 className="w-7 h-7 text-zinc-600 mx-auto mb-2" />
                <p className="text-sm font-medium text-zinc-200">No protected sites assigned</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Properties registered in your organization will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="border border-zinc-800 bg-[#111114] rounded-[4px] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-800 text-xs font-medium text-zinc-400 bg-[#0D0D10]">
                      <th className="py-3 px-4">Site Address</th>
                      <th className="py-3 px-4">Primary Contact</th>
                      <th className="py-3 px-4">WhatsApp</th>
                      <th className="py-3 px-4">Coordinates</th>
                      <th className="py-3 px-4">Alerts</th>
                      <th className="py-3 px-4 text-right">Route</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 text-sm">
                    {houses.map((house) => (
                      <tr key={house.houseId} className="hover:bg-zinc-900/40">
                        <td className="py-3.5 px-4 font-medium text-white">{house.address}</td>
                        <td className="py-3.5 px-4">
                          <div className="text-zinc-200">{house.ownerName || '—'}</div>
                          <div className="text-xs text-zinc-500">{house.ownerEmail}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-300 tabular-nums">
                          {house.ownerWhatsapp || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-zinc-400 tabular-nums">
                          {house.coords?.lat != null
                            ? `${house.coords.lat.toFixed(5)}, ${house.coords.lng.toFixed(5)}`
                            : 'Not set'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-300 tabular-nums">
                          {(house.activeAlerts || []).length}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {house.coords?.lat != null && (
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${house.coords.lat}&mlon=${house.coords.lng}#map=16/${house.coords.lat}/${house.coords.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white"
                            >
                              Map <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <>
              {/* Queue Search & Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[240px] max-w-sm">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by address, contact, or hazard..."
                    className="w-full bg-[#111114] border border-zinc-800 focus:border-zinc-600 outline-none pl-9 pr-3 py-1.5 text-sm text-white placeholder:text-zinc-500 rounded-[4px]"
                  />
                </div>

                <div className="inline-flex border border-zinc-800 bg-[#111114] rounded-[4px] p-0.5">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'OPEN', label: 'Open' },
                    { id: 'RESOLVED', label: 'Resolved' },
                    { id: 'FALSE_ALARM', label: 'False Alarm' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-[3px] transition-colors ${
                        statusFilter === tab.id
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Master-Detail Dispatch Workspace */}
              {filteredIncidents.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] rounded-[4px] p-14 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2.5" />
                  <h2 className="text-sm font-semibold text-white">
                    {activeNav === 'drills' ? 'No mock drills recorded' : 'No matching incidents'}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                    {activeNav === 'drills'
                      ? 'Simulated site drills triggered by property users will appear here for team training.'
                      : 'Confirmed fire and smoke escalations from protected sites appear here automatically.'}
                  </p>
                </div>
              ) : (
                <div className="grid lg:grid-cols-12 gap-5 items-start">
                  {/* Left Incident Queue */}
                  <div className="lg:col-span-5 border border-zinc-800 bg-[#111114] rounded-[4px] divide-y divide-zinc-800/80 overflow-hidden">
                    {filteredIncidents.map((inc) => {
                      const isSelected = selectedIncident?.alertId === inc.alertId;
                      const st = RESPONSE_STATUSES.find((s) => s.id === inc.effectiveStatus);
                      const isClosed = ['RESOLVED', 'FALSE_ALARM'].includes(inc.effectiveStatus);
                      const dotColor = isClosed
                        ? st?.dot || 'bg-zinc-500'
                        : inc.isMockDrill
                          ? 'bg-amber-400'
                          : 'bg-red-500';

                      return (
                        <button
                          key={inc.alertId}
                          type="button"
                          onClick={() => setSelectedIncidentId(inc.alertId)}
                          className={`w-full text-left px-4 py-3.5 transition-colors block border-l-2 ${
                            isSelected
                              ? 'bg-zinc-900/90 border-l-red-600'
                              : 'border-l-transparent hover:bg-zinc-900/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                              <span className="text-sm font-medium text-white truncate">
                                {inc.houseAddress}
                              </span>
                            </div>
                            <span className="text-xs text-zinc-500 shrink-0 tabular-nums">
                              {formatRelativeTime(inc.sortMs)}
                            </span>
                          </div>

                          <div className="mt-1.5 pl-4 flex items-center justify-between gap-2 text-xs">
                            <span className="text-zinc-400">
                              {formatHazardName(inc.detectionData?.className)} &middot;{' '}
                              {Math.round(Number(inc.detectionData?.confidence || 0) * 100)}%
                              {inc.isMockDrill ? ' · Drill' : ''}
                            </span>
                            <span className="text-zinc-300 font-medium">
                              {STATUS_LABEL_MAP[inc.effectiveStatus] || inc.effectiveStatus}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Detail Inspector */}
                  {selectedIncident && (
                    <div className="lg:col-span-7 bg-[#111114] border border-zinc-800 rounded-[4px] overflow-hidden">
                      {/* Inspector Header */}
                      <div className="px-5 py-4 border-b border-zinc-800 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-medium ${
                                selectedIncident.isMockDrill ? 'text-amber-400' : 'text-red-400'
                              }`}
                            >
                              {selectedIncident.isMockDrill ? 'Mock Drill' : 'Real Incident'}
                            </span>
                            <span className="text-zinc-700">&bull;</span>
                            <span className="text-zinc-400 inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatExactTime(selectedIncident.createdAt)}
                            </span>
                            <span className="text-zinc-700">&bull;</span>
                            <span className="font-mono text-zinc-500">
                              #{selectedIncident.alertId.slice(0, 8)}
                            </span>
                          </div>
                          <h2 className="text-base font-semibold text-white mt-1 truncate">
                            {selectedIncident.houseAddress}
                          </h2>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteIncident(selectedIncident.alertId)}
                          className="p-2 text-zinc-500 hover:text-red-400 hover:bg-zinc-900 rounded-[4px] transition-colors shrink-0"
                          title="Delete incident record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="p-5 space-y-5">
                        {/* Evidence Snapshot + Live Site Map */}
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <p className="text-xs font-medium text-zinc-400">Camera Evidence</p>
                            {selectedIncident.imageUrl ? (
                              <div className="relative h-48 sm:h-52 bg-black border border-zinc-800 rounded-[4px] overflow-hidden">
                                <img
                                  src={selectedIncident.imageUrl}
                                  alt="Detected fire or smoke frame"
                                  className="w-full h-full object-contain"
                                />
                                <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/80 border border-zinc-800 rounded-[3px] text-[11px] text-zinc-200">
                                  {formatHazardName(selectedIncident.detectionData?.className)} &middot;{' '}
                                  {Math.round(Number(selectedIncident.detectionData?.confidence || 0) * 100)}%
                                </div>
                              </div>
                            ) : (
                              <div className="h-48 sm:h-52 border border-zinc-800 bg-[#09090B] rounded-[4px] flex items-center justify-center px-4 text-center text-xs text-zinc-500">
                                {selectedIncident.isMockDrill
                                  ? 'No snapshot captured for this mock drill'
                                  : 'Snapshot unavailable'}
                              </div>
                            )}
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-medium text-zinc-400">Site Location</p>
                              {selectedIncident.houseCoords?.lat != null && (
                                <a
                                  href={`https://maps.google.com/?q=${selectedIncident.houseCoords.lat},${selectedIncident.houseCoords.lng}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white"
                                >
                                  Open route <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                            <IncidentMap
                              lat={selectedIncident.houseCoords?.lat}
                              lng={selectedIncident.houseCoords?.lng}
                              label={selectedIncident.houseAddress}
                              unitLat={gpsActive ? unitCoords?.lat : null}
                              unitLng={gpsActive ? unitCoords?.lng : null}
                            />
                          </div>
                        </div>

                        {/* Site Contact & Coordinates Strip */}
                        <div className="grid sm:grid-cols-3 gap-3 p-3.5 bg-[#09090B] border border-zinc-800/80 rounded-[4px] text-xs">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-zinc-500">Property Owner</p>
                            <p className="text-zinc-100 font-medium truncate flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                              {selectedIncident.ownerName || selectedIncident.ownerEmail || '—'}
                            </p>
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-zinc-500">WhatsApp / Phone</p>
                            <p className="text-zinc-100 font-medium truncate flex items-center gap-1.5 tabular-nums">
                              <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                              {selectedIncident.ownerWhatsapp || 'Not provided'}
                            </p>
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-zinc-500">GPS Coordinates</p>
                            <p className="text-zinc-200 font-mono truncate flex items-center gap-1.5 tabular-nums">
                              <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                              {selectedIncident.houseCoords?.lat != null
                                ? `${selectedIncident.houseCoords.lat.toFixed(5)}, ${selectedIncident.houseCoords.lng.toFixed(5)}`
                                : 'Unavailable'}
                            </p>
                          </div>
                        </div>

                        {/* Response Status Controls */}
                        <div className="border-t border-zinc-800 pt-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-medium text-zinc-300">Response Status</p>
                            {unitCoords && gpsActive && (
                              <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                                <Navigation className="w-3 h-3 text-blue-400" />
                                Unit beacon active
                              </span>
                            )}
                          </div>

                          <input
                            type="text"
                            value={responderNotes}
                            onChange={(e) => setResponderNotes(e.target.value)}
                            placeholder="Optional unit ID or dispatch note..."
                            className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-600 outline-none px-3 py-2 text-xs text-white placeholder:text-zinc-600 rounded-[4px]"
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
                                  className={`px-3 py-1.5 text-xs font-medium border rounded-[4px] inline-flex items-center gap-2 transition-colors ${
                                    isActive
                                      ? st.activeClass
                                      : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                                  }`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                                  {st.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Activity Log */}
                        {Array.isArray(selectedIncident.statusHistory) &&
                          selectedIncident.statusHistory.length > 0 && (
                            <div className="border-t border-zinc-800 pt-4 space-y-2">
                              <p className="text-xs font-medium text-zinc-400">Activity</p>
                              <div className="space-y-2 text-xs">
                                {selectedIncident.statusHistory.map((h, idx) => (
                                  <div
                                    key={idx}
                                    className="flex flex-wrap items-baseline justify-between gap-2 text-zinc-400"
                                  >
                                    <span>
                                      <span className="text-zinc-200 font-medium">
                                        {STATUS_LABEL_MAP[h.status] || h.status}
                                      </span>{' '}
                                      by {h.updatedBy}
                                      {h.notes ? ` — "${h.notes}"` : ''}
                                    </span>
                                    <span className="text-zinc-600 tabular-nums">
                                      {formatExactTime(h.timestamp)}
                                    </span>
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
            </>
          )}
        </main>
      </div>
    </div>
  );
}
