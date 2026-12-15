'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Globe,
  Link2,
  Loader2,
  Lock,
  Mail,
  Shield,
  Upload,
  User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { setActiveHubUrl } from '@/lib/apiFetch';
import BrandMark from '@/components/BrandMark';

/**
 * Extracts raw JSON object even if user pasted Firebase Console JS snippet `const firebaseConfig = { ... };`
 */
function parseFlexibleJson(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('Empty JSON content');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const objSlice = trimmed
        .slice(start, end + 1)
        .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
        .replace(/'/g, '"')
        .replace(/,\s*}/g, '}');
      return JSON.parse(objSlice);
    }
    throw new Error('Could not parse Firebase JSON');
  }
}

export default function OrganizationSetupPage() {
  const { runtimeMode, refreshRuntimeConfig, signInWithEmail, signInWithGoogle } = useAuth();
  const router = useRouter();

  const [setupMode, setSetupMode] = useState(
    runtimeMode.mode === 'remote_member' ? 'connect' : 'host'
  ); // 'host' | 'connect'

  // Firebase upload state (for host setup)
  const [showDbUpload, setShowDbUpload] = useState(
    !(runtimeMode.hasWebConfig && runtimeMode.hasServiceAccount)
  );
  const [webConfigText, setWebConfigText] = useState('');
  const [serviceAccountText, setServiceAccountText] = useState('');
  const [savingFirebase, setSavingFirebase] = useState(false);

  // Org creation state
  const [orgName, setOrgName] = useState('');
  const [accessMode, setAccessMode] = useState('private');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Remote Member connect state
  const [hubUrlInput, setHubUrlInput] = useState(runtimeMode.hubUrl || '');
  const [connectBundle, setConnectBundle] = useState(null);

  const handleFileLoad = (file, setter, label) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setter(String(reader.result || ''));
      toast.success(`Loaded ${label}`);
    };
    reader.readAsText(file);
  };

  const handleSaveHostFirebase = async () => {
    setSavingFirebase(true);
    try {
      const webConfig = parseFlexibleJson(webConfigText);
      const serviceAccount = parseFlexibleJson(serviceAccountText);
      const res = await fetch('/api/config/firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'admin_host',
          webConfig,
          serviceAccount,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to save Firebase config');
      await refreshRuntimeConfig();
      setShowDbUpload(false);
      toast.success('Firebase Web SDK & Service Account saved locally.');
    } catch (err) {
      toast.error(err?.message || 'Invalid Firebase JSON files');
    } finally {
      setSavingFirebase(false);
    }
  };

  const handleCreateOrg = async (e) => {
    e.preventDefault();
    if (!(runtimeMode.hasWebConfig && runtimeMode.hasServiceAccount)) {
      toast.error('Save your Firebase Web SDK & Service Account JSON first.');
      setShowDbUpload(true);
      return;
    }
    if (!orgName.trim() || !adminEmail.trim() || adminPassword.length < 6) {
      toast.error('Enter organization name, admin email, and a 6+ char password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/organizations/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgName: orgName.trim(),
          accessMode,
          adminName: adminName.trim() || orgName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Organization setup failed');

      try {
        await signInWithEmail(adminEmail.trim(), adminPassword);
        toast.success(`Organization "${orgName.trim()}" initialized.`);
        router.replace('/admin');
      } catch (authErr) {
        if (authErr?.code === 'auth/operation-not-allowed') {
          toast.error(
            'Email/Password login is disabled in Firebase Console (Authentication -> Sign-in method). Enable it or use Google Sign-In below.',
            { duration: 6000 }
          );
        } else {
          throw authErr;
        }
      }
    } catch (err) {
      toast.error(err?.message || 'Unable to set up organization');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateOrgWithGoogle = async () => {
    if (!(runtimeMode.hasWebConfig && runtimeMode.hasServiceAccount)) {
      toast.error('Save your Firebase Web SDK & Service Account JSON first.');
      setShowDbUpload(true);
      return;
    }
    if (!orgName.trim()) {
      toast.error('Enter your Organization Name first.');
      return;
    }

    setSubmitting(true);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser) return;

      const res = await fetch('/api/organizations/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgName: orgName.trim(),
          accessMode,
          adminName: adminName.trim() || fbUser.displayName || orgName.trim(),
          adminEmail: fbUser.email,
          skipAuthCreate: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Organization setup failed');

      toast.success(`Organization "${orgName.trim()}" initialized with Google Auth.`);
      router.replace('/admin');
    } catch (err) {
      toast.error(err?.message || 'Google organization setup failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportConnectFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const bundle = JSON.parse(String(reader.result || '{}'));
        if (!bundle.hubUrl || !bundle.firebaseConfig?.apiKey) {
          throw new Error('Invalid agnishakti-connect.json file');
        }
        setConnectBundle(bundle);
        setHubUrlInput(bundle.hubUrl);
        toast.success(`Loaded connect profile for ${bundle.orgName || 'Organization'}`);
      } catch (err) {
        toast.error(err?.message || 'Could not parse connect file');
      }
    };
    reader.readAsText(file);
  };

  const handleConnectToOrgHub = async (e) => {
    e.preventDefault();
    if (!hubUrlInput.trim()) {
      toast.error('Upload agnishakti-connect.json or enter the Organization Server URL.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/config/firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'remote_member',
          hubUrl: hubUrlInput.trim(),
          firebaseConfig: connectBundle?.firebaseConfig || null,
          orgId: connectBundle?.orgId || '',
          orgName: connectBundle?.orgName || '',
          orgCode: connectBundle?.orgCode || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not connect to Organization Server');

      setActiveHubUrl(data.hubUrl);
      await refreshRuntimeConfig();
      toast.success(`Connected to ${data.orgName || data.hubUrl}`);
      router.replace('/login');
    } catch (err) {
      toast.error(err?.message || 'Connection failed');
    } finally {
      setSubmitting(false);
    }
  };

  const firebaseReady = runtimeMode.hasWebConfig && runtimeMode.hasServiceAccount;

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col justify-between p-6 sm:p-10">
      <div className="flex items-center justify-between max-w-4xl w-full mx-auto">
        <BrandMark href="/" subtitle="Visual Fire Protection" />
        <Link
          href="/login"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Sign In Portal
        </Link>
      </div>

      <div className="w-full max-w-2xl mx-auto my-8 bg-[#111114] border border-zinc-800 rounded-[2px] p-7 sm:p-9">
        <div className="border-b border-zinc-800 pb-5 mb-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-red-500 mb-2">
            <Shield className="w-3.5 h-3.5" /> Local Instance Setup
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Set up or Connect Your Node
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Host a new organization using your own Firebase project, or link this local node to an existing Organization Server without touching private keys.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid sm:grid-cols-2 border border-zinc-800 bg-[#09090B] mb-6">
          <button
            type="button"
            onClick={() => setSetupMode('host')}
            className={`py-3 px-4 text-xs font-medium text-left border-b sm:border-b-0 sm:border-r border-zinc-800 transition-colors ${
              setupMode === 'host' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            1. Host New Organization (Admin)
          </button>
          <button
            type="button"
            onClick={() => setSetupMode('connect')}
            className={`py-3 px-4 text-xs font-medium text-left transition-colors ${
              setupMode === 'connect' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            2. Connect to Existing Org (User / Responder)
          </button>
        </div>

        {setupMode === 'host' ? (
          <div className="space-y-6">
            {/* Step A: Firebase Credentials */}
            <div className="border border-zinc-800 bg-[#09090B] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Database className={`w-4 h-4 ${firebaseReady ? 'text-emerald-400' : 'text-amber-400'}`} />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      {firebaseReady
                        ? 'Firebase Credentials Connected Locally'
                        : 'Upload Your Firebase Web SDK & Service Account JSON'}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Stored locally on this server only—never shared with remote users.
                    </p>
                  </div>
                </div>
                {firebaseReady && (
                  <button
                    type="button"
                    onClick={() => setShowDbUpload((v) => !v)}
                    className="text-[11px] font-mono text-zinc-400 hover:text-white underline"
                  >
                    {showDbUpload ? 'Hide' : 'Replace Keys'}
                  </button>
                )}
              </div>

              {showDbUpload && (
                <div className="space-y-4 pt-3 border-t border-zinc-800">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-mono uppercase text-zinc-400">
                          Web SDK Config JSON
                        </label>
                        <label className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer inline-flex items-center gap-1">
                          <Upload className="w-3 h-3" /> File
                          <input
                            type="file"
                            accept=".json,.txt,.js"
                            className="hidden"
                            onChange={(e) => handleFileLoad(e.target.files?.[0], setWebConfigText, 'Web SDK Config')}
                          />
                        </label>
                      </div>
                      <textarea
                        rows={4}
                        value={webConfigText}
                        onChange={(e) => setWebConfigText(e.target.value)}
                        placeholder={'{\n  "apiKey": "...",\n  "projectId": "..."\n}'}
                        className="w-full bg-[#111114] border border-zinc-800 p-2.5 text-[11px] font-mono text-zinc-200 rounded-[2px]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-mono uppercase text-zinc-400">
                          Service Account JSON
                        </label>
                        <label className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer inline-flex items-center gap-1">
                          <Upload className="w-3 h-3" /> File
                          <input
                            type="file"
                            accept=".json"
                            className="hidden"
                            onChange={(e) => handleFileLoad(e.target.files?.[0], setServiceAccountText, 'Service Account JSON')}
                          />
                        </label>
                      </div>
                      <textarea
                        rows={4}
                        value={serviceAccountText}
                        onChange={(e) => setServiceAccountText(e.target.value)}
                        placeholder={'{\n  "type": "service_account",\n  "project_id": "...",\n  "private_key": "..."\n}'}
                        className="w-full bg-[#111114] border border-zinc-800 p-2.5 text-[11px] font-mono text-zinc-200 rounded-[2px]"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveHostFirebase}
                    disabled={savingFirebase}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-mono uppercase tracking-wider rounded-[2px] inline-flex items-center gap-2"
                  >
                    {savingFirebase ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    Save &amp; Connect Firebase Locally
                  </button>
                </div>
              )}
            </div>

            {/* Step B: Organization + Admin Form */}
            <form onSubmit={handleCreateOrg} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Organization Name
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Apex Logistics Campus"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white rounded-[2px]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setAccessMode('private')}
                  className={`p-3 text-left border rounded-[2px] ${
                    accessMode === 'private' ? 'border-red-600 bg-red-950/20' : 'border-zinc-800 bg-[#09090B]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Lock className="w-3.5 h-3.5 text-red-500" /> Private Org
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">Admin provisions users &amp; responders.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setAccessMode('public')}
                  className={`p-3 text-left border rounded-[2px] ${
                    accessMode === 'public' ? 'border-red-600 bg-red-950/20' : 'border-zinc-800 bg-[#09090B]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Globe className="w-3.5 h-3.5 text-emerald-400" /> Public Network
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">Open user enrollment; admin-only responders.</p>
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-800">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Admin Name</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Safety Director"
                      required
                      className="w-full bg-[#09090B] border border-zinc-800 outline-none pl-10 pr-3 py-2 text-sm text-white rounded-[2px]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Admin Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@org.com"
                      required
                      className="w-full bg-[#09090B] border border-zinc-800 outline-none pl-10 pr-3 py-2 text-sm text-white rounded-[2px]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Admin Password (or use Google below)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full bg-[#09090B] border border-zinc-800 outline-none pl-10 pr-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold rounded-[2px] flex items-center justify-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Create Organization with Email/Password <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleCreateOrgWithGoogle}
                disabled={submitting}
                className="w-full py-2.5 bg-[#09090B] hover:bg-zinc-900 border border-zinc-800 text-zinc-200 text-sm font-medium rounded-[2px] flex items-center justify-center gap-2"
              >
                Or Create Organization Using Google Account
              </button>
            </form>
          </div>
        ) : (
          <form onSubmit={handleConnectToOrgHub} className="space-y-5">
            <div className="p-4 border border-zinc-800 bg-[#09090B] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Option A: Import Member Connect File (`agnishakti-connect.json`)
                </span>
                <label className="px-3 py-1.5 border border-zinc-700 hover:bg-zinc-900 text-xs text-white cursor-pointer rounded-[2px] inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-red-500" /> Upload JSON
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => handleImportConnectFile(e.target.files?.[0])}
                  />
                </label>
              </div>
              {connectBundle && (
                <p className="text-xs text-emerald-400 font-mono">
                  Ready: {connectBundle.orgName} ({connectBundle.orgCode}) &bull; {connectBundle.hubUrl}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Option B: Organization Server URL (Admin Hub Endpoint)
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={hubUrlInput}
                  onChange={(e) => setHubUrlInput(e.target.value)}
                  placeholder="https://your-org-hub.trycloudflare.com"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm font-mono text-white rounded-[2px]"
                />
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                Your local node fetches only public authentication settings from the Organization Hub and runs camera AI inference locally. No database private key is ever stored here.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold rounded-[2px] flex items-center justify-center gap-2"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Connect Local Node &amp; Continue to Login <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      <p className="text-xs text-zinc-600 text-center">
        AgniShakti &bull; Local-First Distributed Fire Protection
      </p>
    </div>
  );
}
