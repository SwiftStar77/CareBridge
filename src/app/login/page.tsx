'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity,
  Lock,
  Mail,
  AtSign,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { UsernameSchema } from '@/lib/domain/username';
import { sanitizeRedirectPath } from '@/lib/security/guards';

type Mode = 'signin' | 'signup' | 'forgot';

function computePasswordStrength(pwd: string): number {
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[a-z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  // Clamp to 1–5
  return Math.min(5, Math.max(0, score));
}

const STRENGTH_LABELS = ['', 'Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'];
const STRENGTH_COLORS = [
  '',
  '#D95D39', // terracotta — Very Weak
  '#c05000', // darker amber-terracotta — Weak
  '#E89B2D', // amber — Fair
  '#16a34a', // emerald-600 — Strong
  '#15803d', // emerald-700 — Very Strong
];

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get('authError');
    if (authError === 'confirmation') {
      setErrorMsg('This email confirmation link is invalid or expired. Please request a new confirmation email or sign in if your email is already verified.');
    }
  }, []);

  const strength = computePasswordStrength(password);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmationEmail(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) {
          setErrorMsg(error.message);
        } else {
          setSuccessMsg('Check your email for a password reset link.');
        }
        return;
      }

      if (mode === 'signup') {
        const usernameCheck = UsernameSchema.safeParse(username);
        if (!usernameCheck.success) {
          setErrorMsg(usernameCheck.error.issues[0]?.message || 'Invalid username.');
          return;
        }
        const cleanUsername = usernameCheck.data;

        // Check case-insensitive username uniqueness before creating auth account
        const checkRes = await fetch('/api/auth/check-username', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: cleanUsername }),
        });
        const checkData = await checkRes.json();
        if (!checkRes.ok || !checkData.available) {
          setErrorMsg(checkData.error || 'Username already exists. Please choose another.');
          return;
        }

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: fullName.trim() || cleanUsername,
              username: cleanUsername,
            },
          },
        });

        if (error) {
          if (error.message.toLowerCase().includes('username') || error.message.toLowerCase().includes('unique')) {
            setErrorMsg('Username already exists. Please choose another.');
          } else {
            setErrorMsg(error.message);
          }
        } else if (data.session) {
          router.push('/dashboard');
          router.refresh();
        } else {
          // Supabase email-confirmation flow: show a dedicated confirmation screen
          // instead of leaving the signup form where users may attempt to sign in.
          setPassword('');
          setConfirmationEmail(email.trim());
          setSuccessMsg(null);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setErrorMsg(error.message);
        } else {
          const params = new URLSearchParams(window.location.search);
          const target = sanitizeRedirectPath(params.get('redirectTo'));
          router.push(target);
          router.refresh();
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed. Please verify your credentials.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link
          href="/"
          className="inline-flex items-center space-x-2 text-2xl font-bold text-espresso tracking-tight hover:opacity-90"
        >
          <div className="w-10 h-10 rounded-md bg-terracotta text-cream flex items-center justify-center shadow-sm">
            <Activity className="w-6 h-6" aria-hidden="true" />
          </div>
          <span>CareBridge</span>
        </Link>
        <h2 className="mt-4 text-2xl font-extrabold text-espresso">
          {mode === 'signin'
            ? 'Sign in to CareBridge'
            : mode === 'signup'
            ? 'Create Caregiver Account'
            : 'Reset your password'}
        </h2>
        <p className="mt-2 text-sm text-espresso-muted">
          Secure, verified medication adherence &amp; care navigator
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-sand py-8 px-6 sm:px-10 rounded-lg border border-espresso/15 shadow-sm">

          {/* Mode Tabs — only signin / signup */}
          {mode !== 'forgot' && (
            <div className="flex border-b border-espresso/15 mb-6">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`flex-1 pb-3 text-sm font-semibold border-b-2 text-center transition-colors ${
                  mode === 'signin'
                    ? 'border-terracotta text-terracotta'
                    : 'border-transparent text-espresso-muted hover:text-espresso'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`flex-1 pb-3 text-sm font-semibold border-b-2 text-center transition-colors ${
                  mode === 'signup'
                    ? 'border-terracotta text-terracotta'
                    : 'border-transparent text-espresso-muted hover:text-espresso'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Error / Success banners */}
          {errorMsg && (
            <div className="mb-4 p-3 rounded-md bg-terracotta/10 border border-terracotta/30 flex items-start space-x-2 text-xs text-terracotta-dark">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="mb-4 p-3 rounded-md bg-emerald-50 border border-emerald-300 flex items-start space-x-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ---- FORGOT PASSWORD FORM ---- */}
          {mode === 'forgot' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="forgot-email-input" className="block text-xs font-semibold text-espresso">
                  Email Address
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-espresso/40">
                    <Mail className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="forgot-email-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="caregiver@example.com"
                    className="block w-full pl-9 pr-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso placeholder-espresso/40 focus:ring-2 focus:ring-terracotta focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 flex justify-center items-center py-2.5 px-4 border border-transparent rounded-md text-sm font-semibold text-cream bg-terracotta hover:bg-terracotta-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-terracotta transition-colors shadow-xs disabled:opacity-60"
              >
                {loading ? <span>Sending...</span> : <span>Send Reset Link</span>}
              </button>

              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full text-center text-xs text-espresso-muted hover:text-espresso transition-colors mt-2"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {/* ---- SIGNIN / SIGNUP FORM ---- */}
          {confirmationEmail ? (
            <div className="rounded-md border border-emerald-300 bg-emerald-50 p-5 text-emerald-900" role="status" aria-live="polite">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold">Account created — check your email!</h3>
                  <p className="mt-2 text-sm">
                    We sent a confirmation link to <strong>{confirmationEmail}</strong>.
                    Open your inbox (and Spam folder), then click the link to confirm your email.
                  </p>
                  <p className="mt-2 text-sm font-medium">
                    After confirmation, CareBridge will automatically sign you in and take you to your dashboard.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="mt-4 inline-flex items-center rounded-md border border-emerald-700/20 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Back to Sign In
              </button>
            </div>
          ) : mode !== 'forgot' && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="full-name-input" className="block text-xs font-semibold text-espresso">
                      Your Full Name
                    </label>
                    <input
                      id="full-name-input"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Sarah Miller"
                      className="mt-1 block w-full px-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso placeholder-espresso/40 focus:ring-2 focus:ring-terracotta focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="username-input" className="block text-xs font-semibold text-espresso">
                      Username
                    </label>
                    <div className="mt-1 relative rounded-md shadow-xs">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-espresso/40">
                        <AtSign className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <input
                        id="username-input"
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        pattern="[A-Za-z0-9_]{3,24}"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. sarah_miller"
                        className="block w-full pl-9 pr-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso placeholder-espresso/40 focus:ring-2 focus:ring-terracotta focus:outline-none"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-espresso-muted">
                      3–24 characters: letters, numbers, and underscores only.
                    </p>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="email-input" className="block text-xs font-semibold text-espresso">
                  Email Address
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-espresso/40">
                    <Mail className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="email-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="caregiver@example.com"
                    className="block w-full pl-9 pr-3 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso placeholder-espresso/40 focus:ring-2 focus:ring-terracotta focus:outline-none"
                  />
                </div>
              </div>

              {/* Password field with visibility toggle */}
              <div>
                <label htmlFor="password-input" className="block text-xs font-semibold text-espresso">
                  Password
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-espresso/40">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="block w-full pl-9 pr-10 py-2 bg-cream border border-espresso/20 rounded-md text-sm text-espresso placeholder-espresso/40 focus:ring-2 focus:ring-terracotta focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-espresso/40 hover:text-espresso/70 transition-colors focus:outline-none"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Password strength bar — signup only */}
                {mode === 'signup' && password.length > 0 && (
                  <div className="mt-2 space-y-1" aria-live="polite" aria-label={`Password strength: ${STRENGTH_LABELS[strength]}`}>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((seg) => (
                        <div
                          key={seg}
                          className="h-1.5 flex-1 rounded-full transition-colors duration-200"
                          style={{
                            backgroundColor:
                              strength >= seg ? STRENGTH_COLORS[strength] : '#e5d5c5',
                          }}
                        />
                      ))}
                    </div>
                    {strength > 0 && (
                      <p
                        className="text-xs font-medium"
                        style={{ color: STRENGTH_COLORS[strength] }}
                      >
                        {STRENGTH_LABELS[strength]}
                      </p>
                    )}
                  </div>
                )}

                {/* Forgot password link — signin only */}
                {mode === 'signin' && (
                  <div className="mt-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs text-espresso-muted hover:text-terracotta transition-colors focus:outline-none"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-6 flex justify-center items-center py-2.5 px-4 border border-transparent rounded-md text-sm font-semibold text-cream bg-terracotta hover:bg-terracotta-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-terracotta transition-colors shadow-xs disabled:opacity-60"
              >
                {loading ? (
                  <span>Processing...</span>
                ) : mode === 'signin' ? (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
