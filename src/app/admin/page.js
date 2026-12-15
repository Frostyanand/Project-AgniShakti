'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Building2,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';
import LocationPicker from '@/components/LocationPicker';

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#';
  let out = '';
  for (let i = 0; i < 12; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AdminConsolePage() {
  const { currentUser, loading: authLoading, signOutUser } = useAuth();
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('providers'); // 'providers' | 'owners'
  const [searchQuery, setSearchQuery] = useState('');

  const [data, setData] = useState({
    owners: [],
    providers: [],
    admins: [],
    stats: { totalOwners: 0, totalProviders: 0, totalStations: 0, totalProperties: 0, totalAlerts: 0 },
  });

  // Provision Station Modal
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [provisionedCreds, setProvisionedCreds] = useState(null);
  const [stationForm, setStationForm] = useState({
    stationName: '',
    officerName: '',
    email: '',
    password: '',
    stationPhone: '',
    stationAddress: '',
    coords: null,
  });

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadOverview = useCallback(async (userObj, showSpin = false) => {
    if (!userObj) return;
    if (showSpin) setRefreshing(true);
    try {
      const token = await userObj.getIdToken();
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to load system directory');
      }
      const json = await res.json();
      setData({
        owners: json.owners || [],
        providers: json.providers || [],
        admins: json.admins || [],
        stats: json.stats || {},
      });
    } catch (err) {
      toast.error(err?.message || 'Unable to load accounts');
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
    const verifyAndLoad = async () => {
      try {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: currentUser.email }),
        });

        if (!loginRes.ok) {
          router.replace('/login');
          return;
        }
        const loginData = await loginRes.json();
        const role = normalizeRole(loginData.user?.role);

        if (role !== 'admin') {
          toast.error('Administrator access only.');
          router.replace(getDashboardPathForRole(role));
          return;
        }

        if (mounted) setAuthorized(true);
        await loadOverview(currentUser);
      } catch {
        if (mounted) toast.error('Authorization check failed.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    verifyAndLoad();
    return () => {
      mounted = false;
    };
  }, [authLoading, currentUser, router, loadOverview]);

  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.providers;
    return data.providers.filter(
      (p) =>
        p.stationName?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q) ||
        p.address?.toLowerCase().includes(q)
    );
  }, [data.providers, searchQuery]);

  const filteredOwners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.owners;
    return data.owners.filter(
      (o) =>
        o.name?.toLowerCase().includes(q) ||
        o.email?.toLowerCase().includes(q) ||
        o.whatsappNumber?.toLowerCase().includes(q)
    );
  }, [data.owners, searchQuery]);

  const handleProvisionStation = async (e) => {
    e.preventDefault();
    if (!stationForm.coords) {
      toast.error('Select station GPS coordinates first.');
      return;
    }
    if (!stationForm.password || stationForm.password.length < 6) {
      toast.error('Initial login password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(stationForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Station provisioning failed');

      toast.success(`Provisioned ${stationForm.stationName}`);
      setProvisionedCreds({
        stationName: stationForm.stationName,
        email: json.email || stationForm.email,
        password: stationForm.password,
      });
      setStationForm({
        stationName: '',
        officerName: '',
        email: '',
        password: '',
        stationPhone: '',
        stationAddress: '',
        coords: null,
      });
      setShowProvisionModal(false);
      await loadOverview(currentUser);
    } catch (err) {
      toast.error(err?.message || 'Unable to provision fire station');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }

    setResetting(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/providers', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email: resetTarget.email, password: newPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Password update failed');

      toast.success(`Updated login password for ${resetTarget.email}`);
      setProvisionedCreds({
        stationName: resetTarget.stationName,
        email: resetTarget.email,
        password: newPassword,
      });
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error(err?.message || 'Unable to update password');
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteProvider = async (provider) => {
    if (
      !window.confirm(
        `Revoke credentials and remove fire station "${provider.stationName}" (${provider.email})?`
      )
    ) {
      return;
    }

    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/providers', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email: provider.email, stationId: provider.stationId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Delete failed');
      toast.success('Fire station access revoked.');
      await loadOverview(currentUser);
    } catch (err) {
      toast.error(err?.message || 'Failed to remove station');
    }
  };

  const copyCredentials = () => {
    if (!provisionedCreds) return;
    const text = `AgniShakti Responder Login\nStation: ${provisionedCreds.stationName}\nEmail: ${provisionedCreds.email}\nPassword: ${provisionedCreds.password}\nLogin URL: ${window.location.origin}/login`;
    navigator.clipboard?.writeText(text);
    toast.success('Credentials copied to clipboard.');
  };

  const handleSignOut = async () => {
    await signOutUser();
    router.replace('/login');
  };

  if (authLoading || loading || !authorized) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-zinc-700 border-t-red-600 rounded-full animate-spin" />
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          Verifying System Administrator
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-6 border-b border-zinc-800 bg-[#111114] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="inline-flex items-center gap-2.5 text-white">
            <BrandMark href={null} />
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="font-mono text-xs uppercase tracking-wider text-red-500 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" /> System Administration
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline font-mono text-xs text-zinc-400">
            {currentUser?.email}
          </span>
          <button
            type="button"
            onClick={() => loadOverview(currentUser, true)}
            className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-mono uppercase tracking-wider text-zinc-200 rounded-[2px] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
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
        {/* Credentials Handoff Banner after Provisioning or Password Reset */}
        {provisionedCreds && (
          <div className="border border-emerald-800 bg-emerald-950/25 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4" /> Station Credentials Ready for Dispatch Handoff
              </div>
              <p className="text-sm text-white">
                <strong>{provisionedCreds.stationName}</strong> &mdash; Email:{' '}
                <code className="bg-black px-1.5 py-0.5 text-zinc-200 font-mono text-xs">
                  {provisionedCreds.email}
                </code>{' '}
                &bull; Password:{' '}
                <code className="bg-black px-1.5 py-0.5 text-zinc-200 font-mono text-xs">
                  {provisionedCreds.password}
                </code>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyCredentials}
                className="px-3.5 py-2 bg-white text-black text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Details
              </button>
              <button
                type="button"
                onClick={() => setProvisionedCreds(null)}
                className="p-2 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Directory Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-800 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800 bg-[#111114]">
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Fire Stations (Providers)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">
              {data.stats.totalProviders ?? data.providers.length}
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Property Owner Accounts
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">
              {data.stats.totalOwners ?? data.owners.length}
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Protected Properties
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">
              {data.stats.totalProperties ?? 0}
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              Recorded Incidents
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-red-500">
              {data.stats.totalAlerts ?? 0}
            </p>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex border border-zinc-800 bg-[#111114]">
            <button
              type="button"
              onClick={() => setActiveTab('providers')}
              className={`px-4 py-2 text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 ${
                activeTab === 'providers'
                  ? 'bg-white text-black font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Fire Stations ({data.providers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('owners')}
              className={`px-4 py-2 text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 ${
                activeTab === 'owners'
                  ? 'bg-white text-black font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              User Accounts ({data.owners.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by name, email, or address..."
                className="bg-[#111114] border border-zinc-800 focus:border-zinc-500 outline-none pl-9 pr-3 py-2 text-xs text-white rounded-[2px] w-64"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setStationForm((prev) => ({
                  ...prev,
                  password: prev.password || generateTempPassword(),
                }));
                setShowProvisionModal(true);
              }}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider font-semibold rounded-[2px] inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Provision Fire Station
            </button>
          </div>
        </div>

        {/* Tables */}
        {activeTab === 'providers' ? (
          filteredProviders.length === 0 ? (
            <div className="border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
              No fire stations match the current filter.
            </div>
          ) : (
            <div className="border border-zinc-800 divide-y divide-zinc-800 bg-[#111114]">
              {filteredProviders.map((prov) => (
                <div
                  key={`${prov.email}-${prov.stationId || 'none'}`}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-base font-medium text-white">{prov.stationName}</h3>
                      <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-red-900 bg-red-950/30 text-red-400">
                        Provider
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {prov.address || 'No physical address on record'}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-zinc-500 pt-1">
                      <span>Login: {prov.email}</span>
                      {prov.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {prov.phone}
                        </span>
                      )}
                      {prov.coords?.lat != null && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-red-500" />
                          {Number(prov.coords.lat).toFixed(4)}, {Number(prov.coords.lng).toFixed(4)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(prov);
                        setNewPassword(generateTempPassword());
                      }}
                      className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-mono uppercase tracking-wider text-zinc-200 rounded-[2px] inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProvider(prov)}
                      className="p-2 border border-zinc-800 hover:border-red-800 text-zinc-400 hover:text-red-400 rounded-[2px]"
                      title="Revoke Station Account"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredOwners.length === 0 ? (
          <div className="border border-zinc-800 bg-[#111114] p-12 text-center text-sm text-zinc-400">
            No user accounts match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto border border-zinc-800 bg-[#111114]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-800 bg-[#09090B] font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="p-4">Name</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">WhatsApp Contact</th>
                  <th className="p-4">Properties</th>
                  <th className="p-4">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {filteredOwners.map((owner) => (
                  <tr key={owner.email} className="hover:bg-zinc-900/40">
                    <td className="p-4 font-medium text-white">{owner.name || 'Unnamed User'}</td>
                    <td className="p-4 font-mono text-xs text-zinc-300">{owner.email}</td>
                    <td className="p-4 font-mono text-xs text-zinc-400">
                      {owner.whatsappNumber || 'Not configured'}
                    </td>
                    <td className="p-4 font-mono text-xs text-white">{owner.propertyCount}</td>
                    <td className="p-4">
                      <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-zinc-700 text-zinc-300">
                        Property Owner
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Provision Fire Station Modal */}
      {showProvisionModal && (
        <div
          className="fixed inset-0 bg-black/85 z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowProvisionModal(false)}
        >
          <div className="w-full max-w-xl bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
            <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest text-red-500">
                  Admin Provisioning
                </p>
                <h2 className="text-base font-semibold text-white">
                  Create Fire Station &amp; Login Credentials
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowProvisionModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleProvisionStation} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Fire Station Name
                  </label>
                  <input
                    type="text"
                    value={stationForm.stationName}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, stationName: e.target.value })
                    }
                    placeholder="Sector 14 Fire HQ"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Duty Officer / Lead Name
                  </label>
                  <input
                    type="text"
                    value={stationForm.officerName}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, officerName: e.target.value })
                    }
                    placeholder="Station Commander"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Provisioned Login Email
                  </label>
                  <input
                    type="email"
                    value={stationForm.email}
                    onChange={(e) => setStationForm({ ...stationForm, email: e.target.value })}
                    placeholder="dispatch-sector14@fire.org"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Initial Password
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={stationForm.password}
                      onChange={(e) =>
                        setStationForm({ ...stationForm, password: e.target.value })
                      }
                      placeholder="Minimum 6 chars"
                      required
                      className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm font-mono text-white rounded-[2px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setStationForm({ ...stationForm, password: generateTempPassword() })
                      }
                      className="px-2.5 border border-zinc-800 hover:bg-zinc-900 text-[10px] font-mono uppercase text-zinc-300 shrink-0"
                    >
                      Gen
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Emergency Contact Number
                  </label>
                  <input
                    type="tel"
                    value={stationForm.stationPhone}
                    onChange={(e) =>
                      setStationForm({ ...stationForm, stationPhone: e.target.value })
                    }
                    placeholder="+9198..."
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm font-mono text-white rounded-[2px]"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                    Station GPS Coordinates
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowLocationPicker(true)}
                    className="w-full py-2 px-3 bg-[#09090B] hover:bg-zinc-900 border border-zinc-800 text-left text-xs font-mono flex items-center justify-between rounded-[2px]"
                  >
                    <span className="truncate text-zinc-300">
                      {stationForm.coords
                        ? `${stationForm.coords.lat.toFixed(4)}, ${stationForm.coords.lng.toFixed(4)}`
                        : 'Select Coordinates'}
                    </span>
                    <span className="text-red-400 uppercase ml-2 shrink-0">Locate</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Station Street Address
                </label>
                <input
                  type="text"
                  value={stationForm.stationAddress}
                  onChange={(e) =>
                    setStationForm({ ...stationForm, stationAddress: e.target.value })
                  }
                  placeholder="Block C, Industrial Estate"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowProvisionModal(false)}
                  className="px-4 py-2 border border-zinc-800 text-zinc-300 text-xs rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-medium rounded-[2px] inline-flex items-center gap-1.5"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Provision Station &amp; Credentials
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 bg-black/85 z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setResetTarget(null)}
        >
          <div className="w-full max-w-md bg-[#111114] border border-zinc-800 rounded-[2px] overflow-hidden">
            <div className="px-6 py-4 bg-[#09090B] border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Reset Station Password</h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <p className="text-xs text-zinc-400">
                Set a new login password for <strong className="text-white">{resetTarget.stationName}</strong> ({resetTarget.email}).
              </p>
              <input
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                className="w-full bg-[#09090B] border border-zinc-800 px-3 py-2 text-sm font-mono text-white rounded-[2px]"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 border border-zinc-800 text-zinc-300 text-xs rounded-[2px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="px-4 py-2 bg-white text-black text-xs font-semibold rounded-[2px]"
                >
                  {resetting ? 'Updating...' : 'Save Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLocationPicker && (
        <LocationPicker
          initialLocation={stationForm.coords}
          onLocationSelect={(loc) => {
            setStationForm((prev) => ({
              ...prev,
              coords: { lat: loc.latitude, lng: loc.longitude },
            }));
            setShowLocationPicker(false);
          }}
          onClose={() => setShowLocationPicker(false)}
        />
      )}
    </div>
  );
}
