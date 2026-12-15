'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, Building2, Loader2, Lock, Mail, MapPin, Phone, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/apiFetch';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';
import LocationPicker from '@/components/LocationPicker';

export default function UnifiedLoginPortal() {
  const { currentUser, loading, runtimeMode, signInWithEmail, signInWithGoogle, signOutUser } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState('signin'); // 'signin' | 'join'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Join Public Organization (User Account + 1 Property) fields
  const [publicOrgs, setPublicOrgs] = useState([]);
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  const [orgIdentifier, setOrgIdentifier] = useState('');
  const [name, setName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoadingOrgs(true);
    apiFetch('/api/organizations/public')
      .then((res) => (res.ok ? res.json() : { organizations: [] }))
      .then((data) => {
        const list = data.organizations || [];
        setPublicOrgs(list);
        if (list.length > 0) setOrgIdentifier(list[0].orgId);
      })
      .catch(() => {})
      .finally(() => setLoadingOrgs(false));
  }, []);

  const routeSignedInUser = async (fbUser) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fbUser.email }),
    });

    if (res.ok) {
      const data = await res.json();
      const role = normalizeRole(data.user?.role);
      router.replace(getDashboardPathForRole(role));
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!loading && currentUser && !submitting) {
      routeSignedInUser(currentUser).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, currentUser]);

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const fbUser = await signInWithEmail(email.trim(), password);
      const found = await routeSignedInUser(fbUser);
      if (!found) {
        toast.error('This login is not linked to an organization yet.');
        await signOutUser();
      }
    } catch (error) {
      const code = error?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        toast.error('Invalid email or password.');
      } else if (code === 'auth/operation-not-allowed') {
        toast.error(
          'Email/Password login is disabled in Firebase Console (Authentication -> Sign-in method). Enable it or sign in with Google.',
          { duration: 6000 }
        );
      } else {
        toast.error(error?.message || 'Sign-in failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinPublicOrg = async (e) => {
    e.preventDefault();
    if (!orgIdentifier.trim()) {
      toast.error('Select a public organization or enter its join code.');
      return;
    }
    if (!name.trim() || !email.trim() || password.length < 6 || !address.trim()) {
      toast.error('Complete your name, email, password (6+ chars), and property address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgIdentifier: orgIdentifier.trim(),
          email: email.trim(),
          password,
          name: name.trim(),
          whatsappNumber: whatsappNumber.trim(),
          address: address.trim(),
          coords,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not join organization');

      await signInWithEmail(email.trim(), password);
      toast.success('Joined organization. Opening property workspace.');
      router.replace('/owner-dashboard');
    } catch (error) {
      toast.error(error?.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    try {
      const fbUser = await signInWithGoogle();
      if (!fbUser) return;
      const found = await routeSignedInUser(fbUser);
      if (!found) {
        toast('Account verified. Choose a public organization below to finish joining.');
        setEmail(fbUser.email || '');
        setName(fbUser.displayName || '');
        setMode('join');
      }
    } catch (error) {
      toast.error(error?.message || 'Google sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col justify-between p-6 sm:p-10">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <BrandMark href="/" subtitle="Visual Fire Protection" />
        <div className="flex items-center gap-4">
          <Link
            href="/setup"
            className="text-xs font-medium text-red-400 hover:text-red-300 transition-colors"
          >
            Set Up Organization
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Home
          </Link>
        </div>
      </div>

      <div className="w-full max-w-md mx-auto my-8 bg-[#111114] border border-zinc-800 rounded-[2px] p-7 sm:p-8">
        <div className="border-b border-zinc-800 pb-4 mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            {mode === 'signin' ? 'Sign in to AgniShakti' : 'Join Public Organization'}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            {mode === 'signin'
              ? 'Sign in with your assigned credentials—you will be routed to your organization dashboard automatically.'
              : 'Enroll a single property account under an open public organization.'}
          </p>
        </div>

        <div className="grid grid-cols-2 border border-zinc-800 bg-[#09090B] mb-6">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`py-2.5 text-xs font-medium transition-colors ${
              mode === 'signin' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('join')}
            className={`py-2.5 text-xs font-medium transition-colors ${
              mode === 'join' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Join Organization
          </button>
        </div>

        {mode === 'signin' ? (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white rounded-[2px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white rounded-[2px]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium rounded-[2px] transition-colors flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Authenticating...
                </>
              ) : (
                <>
                  Sign In <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-zinc-800" />
              <span className="text-[11px] uppercase tracking-wider text-zinc-500">or</span>
              <div className="h-px flex-1 bg-zinc-800" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="w-full py-2.5 bg-[#09090B] hover:bg-zinc-900 border border-zinc-800 text-zinc-200 text-sm font-medium rounded-[2px] transition-colors flex items-center justify-center gap-2.5"
            >
              Continue with Google
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoinPublicOrg} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Public Organization
              </label>
              {publicOrgs.length > 0 ? (
                <select
                  value={orgIdentifier}
                  onChange={(e) => setOrgIdentifier(e.target.value)}
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none px-3 py-2.5 text-sm text-white rounded-[2px]"
                >
                  {publicOrgs.map((org) => (
                    <option key={org.orgId} value={org.orgId}>
                      {org.name} ({org.orgCode})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="p-3 border border-zinc-800 bg-[#09090B] text-xs text-zinc-400">
                  {loadingOrgs
                    ? 'Loading organizations...'
                    : 'No public organizations available right now. Private organizations provision users through their Admin console, or you can set up a new organization.'}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Your Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    required
                    className="w-full bg-[#09090B] border border-zinc-800 outline-none pl-9 pr-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">WhatsApp No.</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="+91..."
                    className="w-full bg-[#09090B] border border-zinc-800 outline-none pl-9 pr-3 py-2 text-sm text-white rounded-[2px]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                required
                className="w-full bg-[#09090B] border border-zinc-800 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                required
                className="w-full bg-[#09090B] border border-zinc-800 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Property Location / Address (1 per account)
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Building B / Home address"
                required
                className="w-full bg-[#09090B] border border-zinc-800 outline-none px-3 py-2 text-sm text-white rounded-[2px]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowLocationPicker(true)}
              className="w-full py-2 px-3 bg-[#09090B] hover:bg-zinc-900 border border-zinc-800 text-left text-xs font-mono flex items-center justify-between rounded-[2px]"
            >
              <span className="flex items-center gap-2 text-zinc-300">
                <MapPin className="w-3.5 h-3.5 text-red-500" />
                {coords
                  ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
                  : 'Pin Property GPS Coordinates'}
              </span>
              <span className="text-red-400 uppercase">{coords ? 'Update' : 'Locate'}</span>
            </button>

            <button
              type="submit"
              disabled={submitting || publicOrgs.length === 0}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-sm font-medium rounded-[2px] transition-colors flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Joining...
                </>
              ) : (
                <>
                  Create Account &amp; Enroll Property <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
          <span>Deploying for an organization?</span>
          <Link href="/setup" className="text-white hover:text-red-400 font-medium inline-flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5" /> Set Up Org
          </Link>
        </div>
      </div>

      {showLocationPicker && (
        <LocationPicker
          initialLocation={coords}
          onLocationSelect={(loc) => {
            setCoords({ lat: loc.latitude, lng: loc.longitude });
            setShowLocationPicker(false);
          }}
          onClose={() => setShowLocationPicker(false)}
        />
      )}

      <p className="text-xs text-zinc-600 text-center">
        AgniShakti &bull; Visual Fire Protection
      </p>
    </div>
  );
}
