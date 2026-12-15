'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowLeft, ArrowRight, Loader2, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getDashboardPathForRole, normalizeRole } from '@/lib/roles';
import BrandMark from '@/components/BrandMark';

export default function UnifiedLoginPortal() {
  const { currentUser, loading, signInWithEmail, signUpWithEmail, signInWithGoogle, signOutUser } =
    useAuth();
  const router = useRouter();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resolveAndRoute = async (fbUser, fallbackName = '', allowAutoOwnerCreate = false) => {
    const loginRes = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fbUser.email }),
    });

    if (loginRes.ok) {
      const data = await loginRes.json();
      const role = normalizeRole(data.user?.role);
      router.replace(getDashboardPathForRole(role));
      return;
    }

    if (loginRes.status === 404 && allowAutoOwnerCreate) {
      const regRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fbUser.email,
          name: fallbackName || fbUser.displayName || fbUser.email.split('@')[0],
        }),
      });
      if (!regRes.ok) {
        const err = await regRes.json().catch(() => ({}));
        throw new Error(err.error || 'Account registration failed');
      }
      router.replace('/owner-dashboard');
      return;
    }

    if (loginRes.status === 404) {
      throw new Error('No active account profile found for this email.');
    }

    const err = await loginRes.json().catch(() => ({}));
    throw new Error(err.error || 'Authentication failed');
  };

  useEffect(() => {
    if (!loading && currentUser && !submitting) {
      resolveAndRoute(currentUser, '', true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, currentUser]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error('Enter your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const fbUser =
        mode === 'signup'
          ? await signUpWithEmail(email.trim(), password, name.trim())
          : await signInWithEmail(email.trim(), password);

      await resolveAndRoute(fbUser, name.trim(), true);
    } catch (error) {
      const code = error?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        toast.error('Invalid email or password.');
      } else if (code === 'auth/email-already-in-use') {
        toast.error('An account already exists with this email. Sign in instead.');
        setMode('signin');
      } else {
        toast.error(error?.message || 'Sign-in failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    try {
      const fbUser = await signInWithGoogle();
      if (fbUser) {
        await resolveAndRoute(fbUser, '', true);
      }
    } catch (error) {
      toast.error(error?.message || 'Google sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col justify-between p-6 sm:p-10">
      {/* Top Bar */}
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <BrandMark href="/" subtitle="EARLY FIRE & SMOKE INTELLIGENCE" />
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>
      </div>

      {/* Centered Credential Card */}
      <div className="w-full max-w-md mx-auto my-10 bg-[#111114] border border-zinc-800 rounded-[2px] p-7 sm:p-8">
        <div className="border-b border-zinc-800 pb-4 mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            {mode === 'signin' ? 'Sign in to AgniShakti' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            {mode === 'signin'
              ? 'Enter your credentials to open your property monitor, fire station command, or admin portal.'
              : 'Protect residential or commercial sites with automated fire monitoring.'}
          </p>
        </div>

        {/* Mode Toggle */}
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
            onClick={() => setMode('signup')}
            className={`py-2.5 text-xs font-medium transition-colors ${
              mode === 'signup' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name or business"
                  required
                  className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-zinc-600 rounded-[2px]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-zinc-600 rounded-[2px]"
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
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                required
                className="w-full bg-[#09090B] border border-zinc-800 focus:border-zinc-400 outline-none pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-zinc-600 rounded-[2px]"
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
                <Loader2 className="w-4 h-4 animate-spin" /> Verifying...
              </>
            ) : (
              <>
                {mode === 'signin' ? 'Sign In' : 'Create Property Account'}
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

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
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1H12v2.98h5.35c-.48 2.47-2.61 4.19-5.35 4.19A6.27 6.27 0 0 1 5.73 12a6.27 6.27 0 0 1 6.27-6.27c1.54 0 2.94.55 4.02 1.46l2.23-2.23A9.4 9.4 0 0 0 12 2.5 9.5 9.5 0 0 0 2.5 12 9.5 9.5 0 0 0 12 21.5c5.48 0 9.13-3.85 9.13-9.27 0-.4-.04-.77-.1-1.13Z"
            />
          </svg>
          Continue with Google
        </button>

        {mode === 'signup' && (
          <p className="mt-4 text-xs text-zinc-500 leading-relaxed">
            Fire station and municipal responder credentials are provisioned directly by your system administrator.
          </p>
        )}

        {currentUser && (
          <div className="mt-5 p-3 border border-zinc-800 bg-[#09090B] flex items-center justify-between text-xs">
            <span className="text-zinc-400 truncate">Signed in as {currentUser.email}</span>
            <button
              type="button"
              onClick={signOutUser}
              className="text-red-400 hover:text-red-300 font-medium shrink-0 ml-2"
            >
              Sign out
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-zinc-600 text-center">
        AgniShakti &bull; 24/7 Visual Fire Protection
      </p>
    </div>
  );
}
