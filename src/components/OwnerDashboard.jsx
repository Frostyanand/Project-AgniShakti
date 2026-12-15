'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Activity,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  Edit3,
  FileVideo,
  LogOut,
  MapPin,
  Phone,
  Plus,
  Radio,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';
import LocationPicker from '@/components/LocationPicker';
import CameraFeedTile from '@/components/owner/CameraFeedTile';
import CameraDiscoveryModal from '@/components/owner/CameraDiscoveryModal';
import ZoneEditorModal from '@/components/owner/ZoneEditorModal';
import VideoDiagnosticsView from '@/components/owner/VideoDiagnosticsView';
import MockDrillView from '@/components/owner/MockDrillView';
import AlertCountdownModal from '@/components/owner/AlertCountdownModal';

const PYTHON_API_URL = process.env.NEXT_PUBLIC_PYTHON_API_URL || 'http://127.0.0.1:8000';

const NAV_ITEMS = [
  { id: 'cameras', label: 'Live Cameras', icon: Camera },
  { id: 'properties', label: 'Properties', icon: Building2 },
  { id: 'diagnostics', label: 'Video Diagnostics', icon: FileVideo },
  { id: 'drill', label: 'Mock Drill', icon: Radio },
  { id: 'incidents', label: 'Incident Log', icon: Bell },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function OwnerDashboard({ email }) {
  const { signOutUser } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState('cameras');
  const [userProfile, setUserProfile] = useState(null);
  const [houses, setHouses] = useState([]);
  const [camerasList, setCamerasList] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [aiOnline, setAiOnline] = useState(null);
  const [selectedHouseFilter, setSelectedHouseFilter] = useState('ALL');

  // Modals
  const [showAddHouseModal, setShowAddHouseModal] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [showCameraDiscovery, setShowCameraDiscovery] = useState(false);
  const [zoneCamera, setZoneCamera] = useState(null);
  const [editingHouse, setEditingHouse] = useState(null);

  // Forms
  const [houseForm, setHouseForm] = useState({ address: '', monitorPassword: '', coords: null });
  const [editHouseForm, setEditHouseForm] = useState({ address: '', monitorPassword: '' });
  const [whatsappInput, setWhatsappInput] = useState('');
  const [savingWhatsapp, setSavingWhatsapp] = useState(false);
  const [submittingHouse, setSubmittingHouse] = useState(false);

  // Countdown Alert Interrupt
  const [activeAlert, setActiveAlert] = useState(null);
  const [alertCountdown, setAlertCountdown] = useState(0);
  const countdownIntervalRef = useRef(null);
  const activeAlertRef = useRef(null);
  const handledAlertIdsRef = useRef(new Set());

  useEffect(() => {
    activeAlertRef.current = activeAlert;
  }, [activeAlert]);

  const camerasByHouse = useMemo(() => {
    return camerasList.reduce((acc, cam) => {
      if (!acc[cam.houseId]) acc[cam.houseId] = [];
      acc[cam.houseId].push(cam);
      return acc;
    }, {});
  }, [camerasList]);

  const houseMap = useMemo(() => {
    return houses.reduce((acc, h) => {
      acc[h.houseId] = h;
      return acc;
    }, {});
  }, [houses]);

  const activeAlertsByCamera = useMemo(() => {
    const map = {};
    const activePriority = [
      'CONFIRMED_BY_AI',
      'CONFIRMED_BY_GEMINI',
      'PENDING',
      'SENDING_NOTIFICATIONS',
      'DISPATCHED',
      'EN_ROUTE',
      'ON_SCENE',
      'NOTIFIED_COOLDOWN',
    ];
    alerts.forEach((a) => {
      const existing = map[a.cameraId];
      if (!existing) {
        map[a.cameraId] = a;
      } else if (activePriority.includes(a.status) && !activePriority.includes(existing.status)) {
        map[a.cameraId] = a;
      }
    });
    return map;
  }, [alerts]);

  const fetchHouses = useCallback(async () => {
    if (!email) return [];
    const res = await fetch(`/api/houses?ownerEmail=${encodeURIComponent(email)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const list = data.houses || [];
    setHouses(list);
    return list;
  }, [email]);

  const fetchCameras = useCallback(async () => {
    if (!email) return [];
    const res = await fetch(`/api/cameras?ownerEmail=${encodeURIComponent(email)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const list = data.cameras || [];
    setCamerasList(list);
    return list;
  }, [email]);

  const checkAiHealth = useCallback(async () => {
    try {
      const res = await fetch(`${PYTHON_API_URL}/`, { signal: AbortSignal.timeout(2500) });
      setAiOnline(res.ok);
    } catch {
      setAiOnline(false);
    }
  }, []);

  const startAlertCountdown = useCallback((alertData) => {
    if (!alertData?.alertId) return;
    if (handledAlertIdsRef.current.has(alertData.alertId)) return;
    if (activeAlertRef.current?.alertId === alertData.alertId) return;
    if (activeAlertRef.current) return;

    handledAlertIdsRef.current.add(alertData.alertId);
    setActiveAlert(alertData);
    setAlertCountdown(30);

    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

    countdownIntervalRef.current = setInterval(() => {
      setAlertCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(countdownIntervalRef.current);
          setTimeout(async () => {
            setActiveAlert(null);
            try {
              await fetch('/api/alerts/confirm-and-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ alertId: alertData.alertId }),
              });
              toast.success('Incident dispatched to Fire Responder Command.');
            } catch {
              toast.error('Escalation call encountered a network error.');
            }
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const pollAlerts = useCallback(async () => {
    if (!email) return;
    try {
      const res = await fetch(`/api/alerts?ownerEmail=${encodeURIComponent(email)}`);
      if (!res.ok) return;
      const data = await res.json();
      const currentAlerts = data.alerts || [];
      setAlerts(currentAlerts);

      const currentActive = activeAlertRef.current;
      if (currentActive) {
        const updated = currentAlerts.find((a) => a.alertId === currentActive.alertId);
        if (
          updated &&
          ['CANCELLED_BY_USER', 'REJECTED_BY_GEMINI', 'NOTIFIED_COOLDOWN', 'DISPATCHED', 'RESOLVED', 'FALSE_ALARM'].includes(
            updated.status
          )
        ) {
          clearInterval(countdownIntervalRef.current);
          setActiveAlert(null);
          setAlertCountdown(0);
          return;
        }
      }

      if (!currentActive) {
        const fiveMinsAgo = Date.now() - 5 * 60 * 1000;
        const freshConfirm = currentAlerts.find((a) => {
          const ts = a.createdAt?._seconds
            ? a.createdAt._seconds * 1000
            : a.createdAt
              ? new Date(a.createdAt).getTime()
              : 0;
          return (
            ts > fiveMinsAgo &&
            ['CONFIRMED_BY_AI', 'CONFIRMED_BY_GEMINI'].includes(a.status) &&
            !handledAlertIdsRef.current.has(a.alertId)
          );
        });
        if (freshConfirm) {
          startAlertCountdown(freshConfirm);
        }
      }
    } catch {
      // Non-fatal background poll
    }
  }, [email, startAlertCountdown]);

  // Initial load
  useEffect(() => {
    if (!email) return;
    let mounted = true;

    const init = async () => {
      try {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });

        let profile = null;
        if (loginRes.status === 404) {
          const regRes = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email,
              name: email.split('@')[0],
            }),
          });
          if (regRes.ok) {
            const regData = await regRes.json();
            profile = regData.user;
          }
        } else if (loginRes.ok) {
          const loginData = await loginRes.json();
          profile = loginData.user;
          const role = normalizeRole(profile?.role);
          if (role !== 'owner') {
            router.replace(getDashboardPathForRole(role));
            return;
          }
        }

        if (mounted && profile) {
          setUserProfile(profile);
          setWhatsappInput(profile.whatsappNumber || '');
        }

        await Promise.all([fetchHouses(), fetchCameras(), pollAlerts(), checkAiHealth()]);
      } catch {
        if (mounted) toast.error('Failed to initialize workspace.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    init();
    const alertTimer = setInterval(pollAlerts, 5000);
    const healthTimer = setInterval(checkAiHealth, 20000);

    return () => {
      mounted = false;
      clearInterval(alertTimer);
      clearInterval(healthTimer);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [email, router, fetchHouses, fetchCameras, pollAlerts, checkAiHealth]);

  const handleCancelAlert = async () => {
    if (!activeAlert) return;
    const targetId = activeAlert.alertId;
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    setActiveAlert(null);
    setAlertCountdown(0);

    try {
      await fetch('/api/alerts/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId: targetId, userEmail: email }),
      });
      toast.success('Dispatch aborted and incident cleared.');
      pollAlerts();
    } catch {
      toast.error('Failed to notify backend of cancellation.');
    }
  };

  const handleAddHouse = async (e) => {
    e.preventDefault();
    if (!houseForm.address.trim() || !houseForm.coords) {
      toast.error('Enter site address and select GPS coordinates.');
      return;
    }
    setSubmittingHouse(true);
    try {
      const res = await fetch('/api/houses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerEmail: email,
          address: houseForm.address.trim(),
          coords: houseForm.coords,
          monitorPassword: houseForm.monitorPassword.trim() || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to create property');
      toast.success('Property enrolled.');
      setHouseForm({ address: '', monitorPassword: '', coords: null });
      setShowAddHouseModal(false);
      await fetchHouses();
    } catch (err) {
      toast.error(err?.message || 'Property registration failed');
    } finally {
      setSubmittingHouse(false);
    }
  };

  const handleUpdateHouse = async (e) => {
    e.preventDefault();
    if (!editingHouse || !editHouseForm.address.trim()) return;
    try {
      const updates = { address: editHouseForm.address.trim() };
      if (editHouseForm.monitorPassword.trim()) {
        updates.monitorPassword = editHouseForm.monitorPassword.trim();
      }
      const res = await fetch(`/api/houses/${editingHouse.houseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (!res.ok) throw new Error('Failed to update property');
      toast.success('Property updated.');
      setEditingHouse(null);
      await fetchHouses();
    } catch (err) {
      toast.error(err?.message || 'Update failed');
    }
  };

  const handleDeleteHouse = async (houseId) => {
    if (!window.confirm('Delete this property and all linked cameras?')) return;
    try {
      const res = await fetch(`/api/houses/${houseId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      toast.success('Property removed.');
      await Promise.all([fetchHouses(), fetchCameras()]);
    } catch (err) {
      toast.error(err?.message || 'Unable to delete property');
    }
  };

  const handleSaveWhatsapp = async (e) => {
    e.preventDefault();
    setSavingWhatsapp(true);
    try {
      const res = await fetch('/api/auth/update-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, whatsappNumber: whatsappInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save WhatsApp number');
      setUserProfile((prev) => ({ ...prev, whatsappNumber: data.whatsappNumber }));
      toast.success('Emergency WhatsApp contact saved.');
    } catch (err) {
      toast.error(err?.message || 'Unable to update WhatsApp contact');
    } finally {
      setSavingWhatsapp(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    router.replace('/login');
  };

  const filteredCameras = useMemo(() => {
    if (selectedHouseFilter === 'ALL') return camerasList;
    return camerasList.filter((c) => c.houseId === selectedHouseFilter);
  }, [camerasList, selectedHouseFilter]);

  const armedCount = camerasList.filter((c) => c.isMonitoring).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-zinc-700 border-t-red-600 rounded-full animate-spin" />
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          Loading Site Telemetry
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col lg:flex-row">
      {/* Left Fixed Rail Navigation */}
      <aside className="lg:w-64 lg:min-h-screen bg-[#111114] border-b lg:border-b-0 lg:border-r border-zinc-800 flex flex-col justify-between shrink-0">
        <div>
          <div className="px-5 h-16 border-b border-zinc-800 flex items-center justify-between">
            <Link href="/" className="inline-flex items-center gap-2.5 text-white">
              <BrandMark size={24} />
              <span className="font-mono text-xs font-semibold tracking-widest uppercase">
                AgniShakti
              </span>
            </Link>
            <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-zinc-700 text-zinc-400">
              Owner
            </span>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-[2px] whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-black font-semibold'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'cameras' && armedCount > 0 && (
                    <span
                      className={`ml-auto font-mono text-[10px] px-1.5 py-0.5 ${
                        active ? 'bg-red-600 text-white' : 'bg-red-950 text-red-400 border border-red-900'
                      }`}
                    >
                      {armedCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Operator Identity + Engine Status */}
        <div className="hidden lg:block p-4 border-t border-zinc-800 space-y-3">
          <div className="p-3 bg-[#09090B] border border-zinc-800 font-mono text-[11px] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">AI WORKER</span>
              <span className={aiOnline ? 'text-emerald-400' : 'text-amber-400'}>
                {aiOnline === null ? 'CHECKING' : aiOnline ? 'ONLINE :8000' : 'OFFLINE'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">SITES / CAMS</span>
              <span className="text-zinc-200">
                {houses.length} / {camerasList.length}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-medium text-white truncate">{userProfile?.name || 'Property Owner'}</p>
              <p className="font-mono text-[10px] text-zinc-500 truncate">{email}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 border border-zinc-800 hover:border-red-800 text-zinc-400 hover:text-red-400 rounded-[2px]"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Telemetry Bar */}
        <header className="h-16 px-6 border-b border-zinc-800 bg-[#09090B] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Activity className={`w-4 h-4 shrink-0 ${armedCount > 0 ? 'text-red-500' : 'text-zinc-500'}`} />
            <span className="font-mono text-xs uppercase tracking-wider text-zinc-300 truncate">
              {armedCount > 0
                ? `${armedCount} camera channel${armedCount > 1 ? 's' : ''} armed`
                : 'System standby — no cameras currently armed'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddHouseModal(true)}
              className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-zinc-200 text-xs font-mono uppercase tracking-wider rounded-[2px] flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Add Property
            </button>
            <button
              type="button"
              onClick={() => {
                if (houses.length === 0) {
                  toast.error('Add a property before provisioning cameras.');
                  setShowAddHouseModal(true);
                  return;
                }
                setShowCameraDiscovery(true);
              }}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" /> Detect &amp; Add Cameras
            </button>
          </div>
        </header>

        {/* Tab Workspace Content */}
        <div className="p-6 lg:p-8 flex-1 max-w-7xl w-full mx-auto">
          {activeTab === 'cameras' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                    Optical Perimeter
                  </p>
                  <h1 className="mt-1 text-2xl font-semibold text-white">Live Camera Matrix</h1>
                </div>

                {houses.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                      Filter Site:
                    </span>
                    <select
                      value={selectedHouseFilter}
                      onChange={(e) => setSelectedHouseFilter(e.target.value)}
                      className="bg-[#111114] border border-zinc-800 px-3 py-1.5 text-xs text-white rounded-[2px] outline-none"
                    >
                      <option value="ALL">All Properties ({camerasList.length})</option>
                      {houses.map((h) => (
                        <option key={h.houseId} value={h.houseId}>
                          {h.address} ({(camerasByHouse[h.houseId] || []).length})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {houses.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] p-12 text-center">
                  <Building2 className="w-8 h-8 text-zinc-600 mx-auto mb-3" />
                  <h2 className="text-lg font-medium text-white">No Properties Enrolled</h2>
                  <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                    Register a building or facility with its GPS coordinates first so connected cameras and fire stations link accurately.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddHouseModal(true)}
                    className="mt-6 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] inline-flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" /> Register First Property
                  </button>
                </div>
              ) : filteredCameras.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] p-12 text-center">
                  <Camera className="w-8 h-8 text-zinc-600 mx-auto mb-3" />
                  <h2 className="text-lg font-medium text-white">No Cameras Provisioned</h2>
                  <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                    Scan locally attached USB webcams or enroll RTSP IP streams for this property.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCameraDiscovery(true)}
                    className="mt-6 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] inline-flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4" /> Auto-Detect Connected Cameras
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredCameras.map((cam) => (
                    <CameraFeedTile
                      key={cam.cameraId}
                      camera={cam}
                      houseAddress={houseMap[cam.houseId]?.address}
                      activeAlert={activeAlertsByCamera[cam.cameraId]}
                      onToggleMonitoring={fetchCameras}
                      onCameraDeleted={fetchCameras}
                      onOpenZones={(c) => setZoneCamera(c)}
                      onAlertTriggered={(newAlert) => {
                        pollAlerts();
                        startAlertCountdown(newAlert);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'properties' && (
            <div className="space-y-6">
              <div className="flex items-end justify-between border-b border-zinc-800 pb-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                    Protected Facilities
                  </p>
                  <h1 className="mt-1 text-2xl font-semibold text-white">Properties &amp; Sites</h1>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddHouseModal(true)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Enroll Site
                </button>
              </div>

              {houses.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
                  No enrolled sites yet.
                </div>
              ) : (
                <div className="border border-zinc-800 divide-y divide-zinc-800 bg-[#111114]">
                  {houses.map((house) => {
                    const cams = camerasByHouse[house.houseId] || [];
                    return (
                      <div
                        key={house.houseId}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2.5">
                            <h3 className="text-base font-medium text-white">{house.address}</h3>
                            {house.monitorPassword && (
                              <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-zinc-700 text-zinc-400">
                                Abort PIN Set
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-zinc-500">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-red-500" />
                              {house.coords?.lat?.toFixed(4)}, {house.coords?.lng?.toFixed(4)}
                            </span>
                            <span>{cams.length} camera{cams.length === 1 ? '' : 's'}</span>
                            <span>Station: {house.assignedResponderId || 'Auto-nearest'}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedHouseFilter(house.houseId);
                              setActiveTab('cameras');
                            }}
                            className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-mono uppercase tracking-wider text-zinc-200 rounded-[2px]"
                          >
                            View Feeds
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingHouse(house);
                              setEditHouseForm({
                                address: house.address || '',
                                monitorPassword: '',
                              });
                            }}
                            className="p-2 border border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-white rounded-[2px]"
                            title="Edit Property"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHouse(house.houseId)}
                            className="p-2 border border-zinc-800 hover:border-red-800 text-zinc-400 hover:text-red-400 rounded-[2px]"
                            title="Delete Property"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'diagnostics' && <VideoDiagnosticsView />}

          {activeTab === 'drill' && (
            <MockDrillView
              houses={houses}
              camerasByHouse={camerasByHouse}
              onDrillCreated={(createdAlert) => {
                pollAlerts();
                startAlertCountdown(createdAlert);
              }}
            />
          )}

          {activeTab === 'incidents' && (
            <div className="space-y-6">
              <div className="border-b border-zinc-800 pb-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                  Escalation History
                </p>
                <h1 className="mt-1 text-2xl font-semibold text-white">Incident Audit Log</h1>
              </div>

              {alerts.length === 0 ? (
                <div className="border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
                  No recorded incidents or mock drills for your properties.
                </div>
              ) : (
                <div className="border border-zinc-800 divide-y divide-zinc-800 bg-[#111114]">
                  {alerts.map((al) => (
                    <div key={al.alertId} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border ${
                              al.isMockDrill
                                ? 'border-amber-800 bg-amber-950/40 text-amber-400'
                                : 'border-red-900 bg-red-950/40 text-red-400'
                            }`}
                          >
                            {al.isMockDrill ? 'MOCK DRILL' : 'REAL INCIDENT'}
                          </span>
                          <span className="text-sm font-medium text-white">
                            {houseMap[al.houseId]?.address || al.houseId}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-zinc-500 mt-1">
                          Class: {String(al.detectionData?.className || 'hazard').toUpperCase()} &bull; Camera: {al.cameraId} &bull; Responder: {al.responderStatus || al.status}
                        </p>
                      </div>

                      <span className="font-mono text-xs text-zinc-300 border border-zinc-800 px-2.5 py-1 bg-[#09090B]">
                        {al.responderStatus || al.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="max-w-xl space-y-6">
              <div className="border-b border-zinc-800 pb-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                  Notification Preferences
                </p>
                <h1 className="mt-1 text-2xl font-semibold text-white">Dispatch Contacts &amp; Account</h1>
              </div>

              <form
                onSubmit={handleSaveWhatsapp}
                className="bg-[#111114] border border-zinc-800 rounded-[2px] p-6 space-y-4"
              >
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Owner WhatsApp Alert Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={whatsappInput}
                      onChange={(e) => setWhatsappInput(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm font-mono text-white rounded-[2px]"
                    />
                  </div>
                  <p className="text-xs text-zinc-500 mt-1.5">
                    Receives automated WhatsApp dispatches and frame updates for confirmed real incidents and mock drills.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={savingWhatsapp}
                  className="px-5 py-2.5 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {savingWhatsapp ? 'Saving...' : 'Save Contact Number'}
                </button>
              </form>

              <div className="bg-[#111114] border border-zinc-800 rounded-[2px] p-6 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-white">Sign out of Owner Console</p>
                  <p className="font-mono text-xs text-zinc-500 mt-0.5">{email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2 border border-red-900 text-red-400 hover:bg-red-950/40 text-xs font-mono uppercase tracking-wider rounded-[2px]"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Register Property Modal */}
      {showAddHouseModal && (
        <div
          className="fixed inset-0 bg-black/85 z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowAddHouseModal(false)}
        >
          <div className="w-full max-w-lg bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
            <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Enroll Protected Property</h2>
              <button
                type="button"
                onClick={() => setShowAddHouseModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddHouse} className="p-6 space-y-4">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Site Name &amp; Full Address
                </label>
                <input
                  type="text"
                  value={houseForm.address}
                  onChange={(e) => setHouseForm({ ...houseForm, address: e.target.value })}
                  placeholder="Unit 4B, Okhla Industrial Phase II"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  GPS Coordinates (Station Routing)
                </label>
                <button
                  type="button"
                  onClick={() => setShowLocationPicker(true)}
                  className="w-full py-2.5 px-3 bg-[#09090B] hover:bg-zinc-900 border border-zinc-800 text-left text-xs font-mono flex items-center justify-between rounded-[2px]"
                >
                  <span className="flex items-center gap-2 text-zinc-300">
                    <MapPin className="w-3.5 h-3.5 text-red-500" />
                    {houseForm.coords
                      ? `${houseForm.coords.lat.toFixed(5)}, ${houseForm.coords.lng.toFixed(5)}`
                      : 'Acquire or enter GPS coordinates'}
                  </span>
                  <span className="text-red-400 uppercase">{houseForm.coords ? 'Change' : 'Locate'}</span>
                </button>
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Alert Abort PIN (Optional)
                </label>
                <input
                  type="password"
                  value={houseForm.monitorPassword}
                  onChange={(e) => setHouseForm({ ...houseForm, monitorPassword: e.target.value })}
                  placeholder="Required to cancel active 30s alarms"
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowAddHouseModal(false)}
                  className="px-4 py-2 border border-zinc-800 text-zinc-300 text-xs rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingHouse}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-medium rounded-[2px]"
                >
                  {submittingHouse ? 'Saving...' : 'Enroll Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Property Modal */}
      {editingHouse && (
        <div
          className="fixed inset-0 bg-black/85 z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setEditingHouse(null)}
        >
          <div className="w-full max-w-md bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
            <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Update Property</h2>
              <button
                type="button"
                onClick={() => setEditingHouse(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateHouse} className="p-6 space-y-4">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Site Address
                </label>
                <input
                  type="text"
                  value={editHouseForm.address}
                  onChange={(e) => setEditHouseForm({ ...editHouseForm, address: e.target.value })}
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 px-3 py-2 text-sm text-white rounded-[2px]"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  New Abort PIN (Leave blank to keep existing)
                </label>
                <input
                  type="password"
                  value={editHouseForm.monitorPassword}
                  onChange={(e) =>
                    setEditHouseForm({ ...editHouseForm, monitorPassword: e.target.value })
                  }
                  className="w-full bg-[#09090B] border border-zinc-800 px-3 py-2 text-sm text-white rounded-[2px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingHouse(null)}
                  className="px-4 py-2 border border-zinc-800 text-zinc-300 text-xs rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-white text-black text-xs font-semibold rounded-[2px]"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GPS Coordinate Picker Modal */}
      {showLocationPicker && (
        <LocationPicker
          initialLocation={houseForm.coords}
          onLocationSelect={(loc) => {
            setHouseForm((prev) => ({
              ...prev,
              coords: { lat: loc.latitude, lng: loc.longitude },
            }));
            setShowLocationPicker(false);
          }}
          onClose={() => setShowLocationPicker(false)}
        />
      )}

      {/* Multi-Camera Auto-Discovery Modal */}
      {showCameraDiscovery && (
        <CameraDiscoveryModal
          houses={houses}
          defaultHouseId={selectedHouseFilter !== 'ALL' ? selectedHouseFilter : houses[0]?.houseId}
          existingCameras={camerasList}
          onClose={() => setShowCameraDiscovery(false)}
          onAdded={fetchCameras}
        />
      )}

      {/* Sanctioned Flame Zone Polygon Editor */}
      {zoneCamera && (
        <ZoneEditorModal camera={zoneCamera} onClose={() => setZoneCamera(null)} />
      )}

      {/* 30-Second Critical Countdown Modal */}
      {activeAlert && (
        <AlertCountdownModal
          alert={activeAlert}
          countdown={alertCountdown}
          houseAddress={houseMap[activeAlert.houseId]?.address}
          hasMonitorPassword={Boolean(houseMap[activeAlert.houseId]?.monitorPassword)}
          onCancelConfirmed={handleCancelAlert}
        />
      )}
    </div>
  );
}
