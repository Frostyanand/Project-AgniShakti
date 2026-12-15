'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Settings,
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

function formatTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function OrganizationAdminPage() {
  const { currentUser, loading: authLoading, signOutUser } = useAuth();
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeNav, setActiveNav] = useState('responders'); // 'responders' | 'users' | 'alerts' | 'settings'
  const [searchQuery, setSearchQuery] = useState('');

  const [orgData, setOrgData] = useState({
    organization: { name: '', orgCode: '', accessMode: 'private' },
    providers: [],
    owners: [],
    alerts: [],
    stats: { totalResponders: 0, totalUsers: 0, totalCameras: 0, activeAlerts: 0 },
  });

  // Modals & Credentials feedback
  const [showResponderModal, setShowResponderModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [issuedAccount, setIssuedAccount] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [responderForm, setResponderForm] = useState({
    name: '',
    unitName: '',
    email: '',
    password: '',
    phone: '',
    whatsappNumber: '',
  });

  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    whatsappNumber: '',
    address: '',
    coords: null,
    monitorPassword: '',
  });

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const [hubUrlExport, setHubUrlExport] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && !hubUrlExport) {
      setHubUrlExport(window.location.origin);
    }
  }, [hubUrlExport]);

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
        throw new Error(err.error || 'Failed to load organization overview');
      }
      const json = await res.json();
      setOrgData({
        organization: json.organization || {},
        providers: json.providers || [],
        owners: json.owners || [],
        alerts: json.alerts || [],
        stats: json.stats || {},
      });
    } catch (err) {
      toast.error(err?.message || 'Unable to load workspace');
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
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: currentUser.email }),
        });
        if (!res.ok) {
          router.replace('/login');
          return;
        }
        const json = await res.json();
        const role = normalizeRole(json.user?.role);
        if (role !== 'admin') {
          router.replace(getDashboardPathForRole(role));
          return;
        }
        if (mounted) setAuthorized(true);
        await loadOverview(currentUser);
      } catch {
        if (mounted) toast.error('Failed to verify session');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    verifyAndLoad();
    return () => {
      mounted = false;
    };
  }, [authLoading, currentUser, router, loadOverview]);

  const setAccessMode = async (nextMode) => {
    if (orgData.organization?.accessMode === nextMode) return;
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/overview', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ accessMode: nextMode }),
      });
      if (!res.ok) throw new Error('Failed to update enrollment policy');
      setOrgData((prev) => ({
        ...prev,
        organization: { ...prev.organization, accessMode: nextMode },
      }));
      toast.success(
        nextMode === 'public'
          ? 'Enrollment policy updated to Public.'
          : 'Enrollment policy updated to Private.'
      );
    } catch (err) {
      toast.error(err?.message || 'Update failed');
    }
  };

  const handleProvisionResponder = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(responderForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not create responder');

      toast.success(`Added ${responderForm.unitName || responderForm.name}`);
      setIssuedAccount({
        label: responderForm.unitName || responderForm.name,
        role: 'Responder',
        email: json.email || responderForm.email,
        password: responderForm.password,
      });
      setResponderForm({ name: '', unitName: '', email: '', password: '', phone: '', whatsappNumber: '' });
      setShowResponderModal(false);
      await loadOverview(currentUser);
    } catch (err) {
      toast.error(err?.message || 'Failed to add responder');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProvisionUser = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(userForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not create user account');

      toast.success(`Added ${userForm.name}`);
      setIssuedAccount({
        label: userForm.name,
        role: 'User',
        email: json.email || userForm.email,
        password: userForm.password,
      });
      setUserForm({
        name: '',
        email: '',
        password: '',
        whatsappNumber: '',
        address: '',
        coords: null,
        monitorPassword: '',
      });
      setShowUserModal(false);
      await loadOverview(currentUser);
    } catch (err) {
      toast.error(err?.message || 'Failed to add user');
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
    setSubmitting(true);
    try {
      const token = await currentUser.getIdToken();
      const endpoint = resetTarget.role === 'provider' ? '/api/admin/providers' : '/api/admin/users';
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email: resetTarget.email, password: newPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Password update failed');

      setIssuedAccount({
        label: resetTarget.name,
        role: resetTarget.role === 'provider' ? 'Responder' : 'User',
        email: resetTarget.email,
        password: newPassword,
      });
      setResetTarget(null);
      setNewPassword('');
      toast.success('Password updated.');
    } catch (err) {
      toast.error(err?.message || 'Password update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveMember = async (email, role) => {
    if (!window.confirm(`Remove ${email} from this organization?`)) return;
    try {
      const token = await currentUser.getIdToken();
      const endpoint = role === 'provider' ? '/api/admin/providers' : '/api/admin/users';
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error('Removal failed');
      toast.success(`Removed ${email}`);
      await loadOverview(currentUser);
    } catch (err) {
      toast.error(err?.message || 'Failed to remove account');
    }
  };

  const handleDownloadConnectFile = async () => {
    try {
      const res = await fetch(
        `/api/organizations/connect-info?orgId=${encodeURIComponent(orgData.organization?.orgId || '')}`
      );
      if (!res.ok) throw new Error('Could not export connection file');
      const info = await res.json();
      const bundle = {
        hubUrl: hubUrlExport.trim().replace(/\/+$/, ''),
        orgId: info.orgId || orgData.organization?.orgId,
        orgName: info.orgName || orgData.organization?.name,
        orgCode: info.orgCode || orgData.organization?.orgCode,
        accessMode: orgData.organization?.accessMode,
        firebaseConfig: info.firebaseConfig,
      };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `agnishakti-connect-${(orgData.organization?.orgCode || 'org').toLowerCase()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Connection file downloaded.');
    } catch (err) {
      toast.error(err?.message || 'Export failed');
    }
  };

  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orgData.providers;
    return orgData.providers.filter(
      (p) =>
        p.name?.toLowerCase().includes(q) ||
        p.unitName?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q)
    );
  }, [orgData.providers, searchQuery]);

  const filteredOwners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orgData.owners;
    return orgData.owners.filter(
      (o) =>
        o.name?.toLowerCase().includes(q) ||
        o.email?.toLowerCase().includes(q) ||
        o.address?.toLowerCase().includes(q)
    );
  }, [orgData.owners, searchQuery]);

  if (authLoading || loading || !authorized) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-7 h-7 border-2 border-zinc-800 border-t-red-600 rounded-full animate-spin" />
        <p className="text-xs text-zinc-500">Loading organization workspace...</p>
      </div>
    );
  }

  const org = orgData.organization;
  const isPublic = org?.accessMode === 'public';

  const navItems = [
    { id: 'responders', label: 'Responders', icon: Shield, count: orgData.providers.length },
    { id: 'users', label: 'Users & Properties', icon: Users, count: orgData.owners.length },
    { id: 'alerts', label: 'Incidents', icon: AlertTriangle, count: orgData.stats.activeAlerts },
    { id: 'settings', label: 'Organization Settings', icon: Settings },
  ];

  const pageHeaderMap = {
    responders: {
      title: 'Responders',
      subtitle: 'Safety personnel and dispatch teams authorized to monitor all sites in this organization.',
    },
    users: {
      title: 'Users & Properties',
      subtitle: 'Registered property accounts and connected surveillance devices.',
    },
    alerts: {
      title: 'Incidents',
      subtitle: 'Active alerts, responder status updates, and historical drill records.',
    },
    settings: {
      title: 'Organization Settings',
      subtitle: 'Control how new users join your network and export connection files for remote desktops.',
    },
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col lg:flex-row">
      {/* Left Navigation Sidebar */}
      <aside className="lg:w-64 lg:min-h-screen bg-[#0D0D10] border-b lg:border-b-0 lg:border-r border-zinc-800/80 flex flex-col justify-between shrink-0">
        <div>
          <div className="h-14 px-5 border-b border-zinc-800/80 flex items-center">
            <BrandMark href="/" />
          </div>

          {/* Organization Context Summary */}
          <div className="px-4 py-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-[4px] bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0 text-zinc-300">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{org?.name || 'Organization'}</p>
                <div className="flex items-center gap-1.5 mt-0.5 text-xs text-zinc-400">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isPublic ? 'bg-emerald-500' : 'bg-zinc-400'
                    }`}
                  />
                  <span>{isPublic ? 'Public network' : 'Private access'}</span>
                </div>
              </div>
            </div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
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
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs tabular-nums ${
                        item.id === 'alerts' && item.count > 0
                          ? 'text-red-400 font-semibold'
                          : 'text-zinc-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Admin Footer */}
        <div className="hidden lg:flex items-center justify-between gap-2 p-4 border-t border-zinc-800/80 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-zinc-200 truncate">Administrator</p>
            <p className="text-zinc-500 truncate">{currentUser?.email}</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOutUser();
              router.replace('/login');
            }}
            className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-900 rounded-[4px] transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Minimal Workspace Topbar */}
        <header className="h-14 px-6 lg:px-10 border-b border-zinc-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span>{org?.name}</span>
            <span>/</span>
            <span className="text-zinc-200 font-medium">{pageHeaderMap[activeNav].title}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadOverview(currentUser, true)}
              className="px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 rounded-[4px] transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOutUser();
                router.replace('/login');
              }}
              className="lg:hidden px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white rounded-[4px]"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 px-6 lg:px-10 py-8 max-w-6xl w-full">
          {/* Page Header Row */}
          <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-zinc-800/80">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white">
                {pageHeaderMap[activeNav].title}
              </h1>
              <p className="mt-1 text-sm text-zinc-400">{pageHeaderMap[activeNav].subtitle}</p>
            </div>

            <div className="flex items-center gap-3">
              {(activeNav === 'responders' || activeNav === 'users') && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name or email..."
                    className="bg-[#111114] border border-zinc-800 focus:border-zinc-600 outline-none pl-9 pr-3 py-1.5 text-sm text-white placeholder:text-zinc-600 rounded-[4px] w-56"
                  />
                </div>
              )}

              {activeNav === 'responders' && (
                <button
                  type="button"
                  onClick={() => {
                    setResponderForm((p) => ({ ...p, password: p.password || generateTempPassword() }));
                    setShowResponderModal(true);
                  }}
                  className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium rounded-[4px] transition-colors inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Add Responder
                </button>
              )}

              {activeNav === 'users' && (
                <button
                  type="button"
                  onClick={() => {
                    setUserForm((p) => ({ ...p, password: p.password || generateTempPassword() }));
                    setShowUserModal(true);
                  }}
                  className="px-4 py-2 bg-white hover:bg-zinc-200 text-black text-sm font-medium rounded-[4px] transition-colors inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Add User
                </button>
              )}
            </div>
          </div>

          {/* Inline Credential Handoff Alert */}
          {issuedAccount && (
            <div className="mt-6 rounded-[4px] border border-emerald-800/70 bg-emerald-950/20 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  {issuedAccount.role} credentials ready for {issuedAccount.label}
                </div>
                <p className="text-sm text-zinc-200">
                  Email: <code className="font-mono text-white">{issuedAccount.email}</code> &middot; Password:{' '}
                  <code className="font-mono text-white">{issuedAccount.password}</code>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const txt = `AgniShakti ${issuedAccount.role} Login\nOrganization: ${org?.name}\nEmail: ${issuedAccount.email}\nPassword: ${issuedAccount.password}\nLogin: ${window.location.origin}/login`;
                    navigator.clipboard?.writeText(txt);
                    toast.success('Copied login credentials.');
                  }}
                  className="px-3 py-1.5 bg-white hover:bg-zinc-200 text-black text-xs font-medium rounded-[4px] inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Credentials
                </button>
                <button
                  type="button"
                  onClick={() => setIssuedAccount(null)}
                  className="p-1.5 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: Responders Table */}
          {activeNav === 'responders' && (
            <div className="mt-6">
              {filteredProviders.length === 0 ? (
                <div className="py-16 border border-dashed border-zinc-800 rounded-[4px] text-center px-6">
                  <Shield className="w-7 h-7 text-zinc-600 mx-auto mb-3" strokeWidth={1.5} />
                  <h2 className="text-base font-medium text-white">No responders assigned yet</h2>
                  <p className="mt-1 text-sm text-zinc-400 max-w-md mx-auto">
                    Add your internal safety crew or municipal fire dispatch account so alerts from any user in {org?.name} escalate directly to them.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setResponderForm((p) => ({ ...p, password: p.password || generateTempPassword() }));
                      setShowResponderModal(true);
                    }}
                    className="mt-5 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium rounded-[4px] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Add First Responder
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-zinc-800/80 rounded-[4px] bg-[#0D0D10]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800/80 text-xs font-medium text-zinc-400">
                        <th className="py-3 px-4">Unit / Team</th>
                        <th className="py-3 px-4">Officer Lead</th>
                        <th className="py-3 px-4">Login Email</th>
                        <th className="py-3 px-4">WhatsApp / Phone</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {filteredProviders.map((prov) => (
                        <tr key={prov.email} className="hover:bg-zinc-900/40 transition-colors">
                          <td className="py-3.5 px-4 font-medium text-white">{prov.unitName}</td>
                          <td className="py-3.5 px-4 text-zinc-300">{prov.name}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-300">{prov.email}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-400">
                            {prov.whatsappNumber || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({ email: prov.email, name: prov.unitName, role: 'provider' });
                                  setNewPassword(generateTempPassword());
                                }}
                                className="px-2.5 py-1 text-xs text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-600 rounded-[4px] inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3 h-3" /> Password
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(prov.email, 'provider')}
                                className="p-1.5 text-zinc-500 hover:text-red-400 rounded-[4px]"
                                title="Remove responder"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Users & Properties Table */}
          {activeNav === 'users' && (
            <div className="mt-6">
              {filteredOwners.length === 0 ? (
                <div className="py-16 border border-dashed border-zinc-800 rounded-[4px] text-center px-6">
                  <Users className="w-7 h-7 text-zinc-600 mx-auto mb-3" strokeWidth={1.5} />
                  <h2 className="text-base font-medium text-white">No property users enrolled yet</h2>
                  <p className="mt-1 text-sm text-zinc-400 max-w-md mx-auto">
                    {isPublic
                      ? `Share join code ${org?.orgCode || ''} with property owners so they can enroll from the sign-in screen, or add accounts directly here.`
                      : 'Provision a user account and assign its protected property location.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setUserForm((p) => ({ ...p, password: p.password || generateTempPassword() }));
                      setShowUserModal(true);
                    }}
                    className="mt-5 px-4 py-2 bg-white hover:bg-zinc-200 text-black text-sm font-medium rounded-[4px] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Add First User
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-zinc-800/80 rounded-[4px] bg-[#0D0D10]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800/80 text-xs font-medium text-zinc-400">
                        <th className="py-3 px-4">User / Site Lead</th>
                        <th className="py-3 px-4">Login Email</th>
                        <th className="py-3 px-4">Property Location</th>
                        <th className="py-3 px-4">Cameras</th>
                        <th className="py-3 px-4">WhatsApp</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {filteredOwners.map((usr) => (
                        <tr key={usr.email} className="hover:bg-zinc-900/40 transition-colors">
                          <td className="py-3.5 px-4 font-medium text-white">{usr.name}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-300">{usr.email}</td>
                          <td className="py-3.5 px-4 text-zinc-300 max-w-xs truncate">
                            {usr.address || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-300 tabular-nums">{usr.cameraCount}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-400">
                            {usr.whatsappNumber || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({ email: usr.email, name: usr.name, role: 'owner' });
                                  setNewPassword(generateTempPassword());
                                }}
                                className="px-2.5 py-1 text-xs text-zinc-300 hover:text-white border border-zinc-800 hover:border-zinc-600 rounded-[4px] inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3 h-3" /> Password
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(usr.email, 'owner')}
                                className="p-1.5 text-zinc-500 hover:text-red-400 rounded-[4px]"
                                title="Remove user"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Incidents Log */}
          {activeNav === 'alerts' && (
            <div className="mt-6">
              {orgData.alerts.length === 0 ? (
                <div className="py-16 border border-dashed border-zinc-800 rounded-[4px] text-center px-6">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500/80 mx-auto mb-3" strokeWidth={1.5} />
                  <h2 className="text-base font-medium text-white">No incidents reported</h2>
                  <p className="mt-1 text-sm text-zinc-400 max-w-md mx-auto">
                    All protected cameras across {org?.name} are currently clear. Escalated hazards and mock drills will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-zinc-800/80 rounded-[4px] bg-[#0D0D10]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800/80 text-xs font-medium text-zinc-400">
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Property</th>
                        <th className="py-3 px-4">Account</th>
                        <th className="py-3 px-4">Hazard</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {orgData.alerts.map((al) => (
                        <tr key={al.alertId} className="hover:bg-zinc-900/40">
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center gap-2 text-xs font-medium">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  al.isMockDrill ? 'bg-amber-400' : 'bg-red-500'
                                }`}
                              />
                              <span className={al.isMockDrill ? 'text-amber-300' : 'text-red-400'}>
                                {al.isMockDrill ? 'Mock Drill' : 'Real Incident'}
                              </span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-white">{al.address}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-400">{al.ownerEmail}</td>
                          <td className="py-3.5 px-4 capitalize text-zinc-300">{al.className}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-zinc-200">{al.status}</td>
                          <td className="py-3.5 px-4 text-xs text-zinc-500">{formatTime(al.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Organization Settings */}
          {activeNav === 'settings' && (
            <div className="mt-8 space-y-10 max-w-3xl">
              {/* Enrollment Policy */}
              <section className="space-y-4">
                <div>
                  <h2 className="text-base font-medium text-white">Enrollment Policy</h2>
                  <p className="text-sm text-zinc-400 mt-0.5">
                    Choose whether users can join this organization themselves or must be created by an administrator.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setAccessMode('private')}
                    className={`p-4 text-left border rounded-[4px] transition-colors ${
                      !isPublic
                        ? 'border-red-600 bg-red-950/15'
                        : 'border-zinc-800 bg-[#0D0D10] hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-white">
                        <Lock className="w-4 h-4 text-zinc-400" /> Private
                      </span>
                      {!isPublic && <Check className="w-4 h-4 text-red-500" />}
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                      Closed organization. Only administrators can add property users and responders.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccessMode('public')}
                    className={`p-4 text-left border rounded-[4px] transition-colors ${
                      isPublic
                        ? 'border-emerald-600 bg-emerald-950/15'
                        : 'border-zinc-800 bg-[#0D0D10] hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-white">
                        <Globe className="w-4 h-4 text-emerald-400" /> Public Network
                      </span>
                      {isPublic && <Check className="w-4 h-4 text-emerald-400" />}
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                      Property users can register via the sign-in screen. Responder accounts stay admin-only.
                    </p>
                  </button>
                </div>

                {org?.orgCode && (
                  <div className="pt-2 flex items-center justify-between p-4 border border-zinc-800/80 bg-[#0D0D10] rounded-[4px]">
                    <div>
                      <p className="text-xs font-medium text-zinc-300">Organization Join Code</p>
                      <p className="font-mono text-sm text-white mt-0.5">{org.orgCode}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(org.orgCode);
                        setCopiedCode(true);
                        toast.success('Copied join code.');
                        setTimeout(() => setCopiedCode(false), 2000);
                      }}
                      className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs font-medium text-white rounded-[4px] inline-flex items-center gap-1.5"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCode ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                )}
              </section>

              {/* Desktop Connection Export */}
              <section className="pt-8 border-t border-zinc-800/80 space-y-4">
                <div>
                  <h2 className="text-base font-medium text-white">Desktop Node Connection</h2>
                  <p className="text-sm text-zinc-400 mt-0.5">
                    Share this server address or connection file with staff and property monitors so their local software connects to your workspace.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      value={hubUrlExport}
                      onChange={(e) => setHubUrlExport(e.target.value)}
                      placeholder="https://safety.yourcompany.com"
                      className="w-full bg-[#0D0D10] border border-zinc-800 focus:border-zinc-500 outline-none pl-9 pr-3 py-2 text-sm font-mono text-white rounded-[4px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadConnectFile}
                    className="px-4 py-2 bg-white hover:bg-zinc-200 text-black text-sm font-medium rounded-[4px] inline-flex items-center justify-center gap-2 shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    Download Connect File
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Modal: Add Responder */}
      {showResponderModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowResponderModal(false)}
        >
          <div className="w-full max-w-lg bg-[#111114] border border-zinc-800 rounded-[4px] overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Add Responder Account</h2>
              <button type="button" onClick={() => setShowResponderModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleProvisionResponder} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Unit / Team Name</label>
                  <input
                    type="text"
                    value={responderForm.unitName}
                    onChange={(e) => setResponderForm({ ...responderForm, unitName: e.target.value })}
                    placeholder="Campus Safety Desk"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Officer Lead</label>
                  <input
                    type="text"
                    value={responderForm.name}
                    onChange={(e) => setResponderForm({ ...responderForm, name: e.target.value })}
                    placeholder="Duty Lead"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    value={responderForm.email}
                    onChange={(e) => setResponderForm({ ...responderForm, email: e.target.value })}
                    placeholder="safety@company.com"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Temporary Password</label>
                  <input
                    type="text"
                    value={responderForm.password}
                    onChange={(e) => setResponderForm({ ...responderForm, password: e.target.value })}
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm font-mono text-white rounded-[4px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">WhatsApp / Phone Number</label>
                <input
                  type="tel"
                  value={responderForm.whatsappNumber}
                  onChange={(e) =>
                    setResponderForm({ ...responderForm, whatsappNumber: e.target.value, phone: e.target.value })
                  }
                  placeholder="+91..."
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm font-mono text-white rounded-[4px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowResponderModal(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-medium rounded-[4px] inline-flex items-center gap-1.5"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create Responder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Property User */}
      {showUserModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setShowUserModal(false)}
        >
          <div className="w-full max-w-lg bg-[#111114] border border-zinc-800 rounded-[4px] overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Add Property User</h2>
              <button type="button" onClick={() => setShowUserModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleProvisionUser} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    value={userForm.name}
                    onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                    placeholder="Warehouse Wing B"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">WhatsApp Alert Number</label>
                  <input
                    type="tel"
                    value={userForm.whatsappNumber}
                    onChange={(e) => setUserForm({ ...userForm, whatsappNumber: e.target.value })}
                    placeholder="+91..."
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm font-mono text-white rounded-[4px]"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    value={userForm.email}
                    onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                    placeholder="wing-b@company.com"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Temporary Password</label>
                  <input
                    type="text"
                    value={userForm.password}
                    onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm font-mono text-white rounded-[4px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Property Address</label>
                <input
                  type="text"
                  value={userForm.address}
                  onChange={(e) => setUserForm({ ...userForm, address: e.target.value })}
                  placeholder="Block B, East Gate"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Coordinates</label>
                  <button
                    type="button"
                    onClick={() => setShowLocationPicker(true)}
                    className="w-full py-2 px-3 bg-[#09090B] border border-zinc-800 text-left text-xs font-mono text-zinc-300 flex items-center justify-between rounded-[4px]"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      {userForm.coords
                        ? `${userForm.coords.lat.toFixed(4)}, ${userForm.coords.lng.toFixed(4)}`
                        : 'Select on map'}
                    </span>
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Abort PIN (Optional)</label>
                  <input
                    type="password"
                    value={userForm.monitorPassword}
                    onChange={(e) => setUserForm({ ...userForm, monitorPassword: e.target.value })}
                    placeholder="Optional PIN"
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm text-white rounded-[4px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-white hover:bg-zinc-200 text-black text-sm font-medium rounded-[4px] inline-flex items-center gap-1.5"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Password */}
      {resetTarget && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs z-40 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setResetTarget(null)}
        >
          <div className="w-full max-w-md bg-[#111114] border border-zinc-800 rounded-[4px] overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Reset Password</h2>
              <button type="button" onClick={() => setResetTarget(null)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <p className="text-sm text-zinc-400">
                Enter a new temporary password for <strong className="text-white">{resetTarget.name}</strong> ({resetTarget.email}).
              </p>
              <input
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-500 outline-none px-3 py-2 text-sm font-mono text-white rounded-[4px]"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-white hover:bg-zinc-200 text-black text-sm font-medium rounded-[4px]"
                >
                  Save Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLocationPicker && (
        <LocationPicker
          initialLocation={userForm.coords}
          onLocationSelect={(loc) => {
            setUserForm((prev) => ({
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
