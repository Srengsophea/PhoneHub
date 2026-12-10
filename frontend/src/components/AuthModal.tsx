import { useState, useEffect, useRef } from 'react';
import { Modal, Button } from './ui';
import {
  useAuth,
  type AuthModalMode,
  GOOGLE_OAUTH_STATE_KEY,
  GOOGLE_OAUTH_RETURN_KEY,
} from '@/stores/auth';
import { useCart } from '@/stores/cart';
import { getErrorMessage } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Mail,
  Lock,
  User,
  Phone,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '339180053333-h2lcu6gj1va2l576gnv6vfa24raa7910.apps.googleusercontent.com';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string; error_description?: string }) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
        };
      };
    };
  }
}

function loadGoogleIdentityScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );

    const finishCheck = () => {
      if (window.google?.accounts?.oauth2) {
        resolve();
      } else {
        reject(
          new Error(
            'Google Sign-In is blocked by your browser or privacy shield. Please disable shields for this site or continue with Email.'
          )
        );
      }
    };

    if (existing) {
      // Remove stale script that may have failed earlier and inject a clean one
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;

    const timeout = window.setTimeout(() => {
      finishCheck();
    }, 2500);

    script.onload = () => {
      window.clearTimeout(timeout);
      // Small tick for GSI namespace initialization
      window.setTimeout(finishCheck, 50);
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(
        new Error(
          'Unable to load Google Sign-In. Please check your connection/ad-blocker or sign in with Email.'
        )
      );
    };
    document.head.appendChild(script);
  });
}

function OtpBoxes({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const handleInput = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const arr = [...digits];
      arr[idx] = '';
      onChange(arr.join(''));
      return;
    }

    // Handle paste or multi-char autofill
    if (clean.length > 1) {
      const merged = clean.slice(0, 6);
      onChange(merged);
      const focusIdx = Math.min(merged.length, 5);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    const arr = [...digits];
    arr[idx] = clean[0];
    onChange(arr.join(''));
    if (idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      onChange(pasted);
      const focusIdx = Math.min(pasted.length, 5);
      inputsRef.current[focusIdx]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleInput(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          aria-label={`Verification code digit ${idx + 1}`}
          className="h-12 w-full rounded-lg border border-zinc-300 bg-white text-center text-lg font-extrabold text-zinc-950 shadow-2xs outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/10 transition disabled:opacity-60"
        />
      ))}
    </div>
  );
}

type RegisterStep = 'details' | 'otp';
type ForgotStep = 'email' | 'otp' | 'reset';

export function AuthModal() {
  const {
    authModal,
    closeAuthModal,
    login,
    loginWithGoogle,
    sendRegisterOtp,
    verifyRegisterOtp,
    sendForgotPasswordOtp,
    verifyForgotPasswordOtp,
    resetPasswordWithOtp,
  } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(authModal.mode || 'login');
  const [registerStep, setRegisterStep] = useState<RegisterStep>('details');
  const [forgotStep, setForgotStep] = useState<ForgotStep>('email');

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const [otpCode, setOtpCode] = useState('');
  const [otpTargetEmail, setOtpTargetEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    password_confirmation: '',
  });

  // Reset state whenever authModal opens or external mode changes
  useEffect(() => {
    if (authModal.open) {
      setMode(authModal.mode || 'login');
      setRegisterStep('details');
      setForgotStep('email');
      setOtpCode('');
      setError(null);
      setInfoNotice(null);
    }
  }, [authModal.open, authModal.mode]);

  // Countdown timer for OTP resend
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setRegisterStep('details');
    setForgotStep('email');
    setOtpCode('');
    setError(null);
    setInfoNotice(null);
    if (nextMode === 'forgot') {
      setFormData((prev) => ({ ...prev, password: '', password_confirmation: '' }));
    }
  };

  const showPasswordConfirm =
    (mode === 'register' && registerStep === 'details') ||
    (mode === 'forgot' && forgotStep === 'reset');

  const passwordsMatch =
    showPasswordConfirm &&
    formData.password_confirmation.length > 0 &&
    formData.password === formData.password_confirmation;

  const passwordsMismatch =
    showPasswordConfirm &&
    formData.password_confirmation.length > 0 &&
    formData.password !== formData.password_confirmation;

  const handleResendOtp = async () => {
    if (cooldown > 0 || resending) return;
    setError(null);
    setInfoNotice(null);
    setResending(true);

    try {
      if (mode === 'register') {
        const res = await sendRegisterOtp(formData);
        setOtpTargetEmail(res.email);
        setCooldown(res.resend_after);
        setOtpCode('');
        setInfoNotice(`New verification code sent to ${res.email}.`);
        toast.success('New OTP code sent to your email.');
      } else if (mode === 'forgot') {
        const res = await sendForgotPasswordOtp(otpTargetEmail || formData.email);
        setOtpTargetEmail(res.email);
        setCooldown(res.resend_after);
        setOtpCode('');
        setInfoNotice(`New reset code sent to ${res.email}.`);
        toast.success('New password reset code sent.');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not resend verification code. Please try again.'));
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    // Validation checks before hitting network
    if (mode === 'register' && registerStep === 'details') {
      if (formData.password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (formData.password !== formData.password_confirmation) {
        setError('Passwords do not match. Please verify both password fields.');
        return;
      }
    }

    if (mode === 'register' && registerStep === 'otp') {
      if (otpCode.replace(/\D/g, '').length !== 6) {
        setError('Please enter the full 6-digit verification code from your email.');
        return;
      }
    }

    if (mode === 'forgot' && forgotStep === 'otp') {
      if (otpCode.replace(/\D/g, '').length !== 6) {
        setError('Please enter the 6-digit reset code sent to your email.');
        return;
      }
    }

    if (mode === 'forgot' && forgotStep === 'reset') {
      if (formData.password.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
      }
      if (formData.password !== formData.password_confirmation) {
        setError('Passwords do not match. Please verify both password fields.');
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        const loggedUser = await login(formData.email, formData.password);
        useCart.getState().fetch();
        toast.success(`Welcome back, ${loggedUser.name}!`);
        closeAuthModal();
      } else if (mode === 'register') {
        if (registerStep === 'details') {
          const res = await sendRegisterOtp(formData);
          setOtpTargetEmail(res.email);
          setCooldown(res.resend_after);
          setOtpCode('');
          setRegisterStep('otp');
          setInfoNotice(res.message);
          toast.success('6-digit OTP sent to your email!');
        } else {
          const createdUser = await verifyRegisterOtp(otpTargetEmail || formData.email, otpCode);
          useCart.getState().fetch();
          toast.success(`Account verified! Welcome, ${createdUser.name}!`);
          closeAuthModal();
        }
      } else if (mode === 'forgot') {
        if (forgotStep === 'email') {
          const res = await sendForgotPasswordOtp(formData.email);
          setOtpTargetEmail(res.email);
          setCooldown(res.resend_after);
          setOtpCode('');
          setForgotStep('otp');
          setInfoNotice(res.message);
          toast.success('Password reset code sent to your email!');
        } else if (forgotStep === 'otp') {
          const msg = await verifyForgotPasswordOtp(otpTargetEmail || formData.email, otpCode);
          setForgotStep('reset');
          setFormData((prev) => ({ ...prev, password: '', password_confirmation: '' }));
          setInfoNotice(msg);
        } else {
          const msg = await resetPasswordWithOtp({
            email: otpTargetEmail || formData.email,
            otp: otpCode,
            password: formData.password,
            password_confirmation: formData.password_confirmation,
          });
          toast.success(msg);
          setMode('login');
          setForgotStep('email');
          setOtpCode('');
          setFormData((prev) => ({
            ...prev,
            email: otpTargetEmail || prev.email,
            password: '',
            password_confirmation: '',
          }));
          setInfoNotice('Password updated! Sign in with your new password.');
        }
      }
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          mode === 'login'
            ? 'Incorrect email or password. Please try again.'
            : 'Unable to complete request. Please check your details and try again.'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const redirectToGoogleOAuth = () => {
    const state = `ph_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
    sessionStorage.setItem(
      GOOGLE_OAUTH_RETURN_KEY,
      window.location.pathname + window.location.search
    );

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', window.location.origin);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('include_granted_scopes', 'true');
    authUrl.searchParams.set('prompt', 'select_account');
    authUrl.searchParams.set('state', state);

    window.location.assign(authUrl.toString());
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setInfoNotice(null);
    setGoogleLoading(true);
    try {
      await loadGoogleIdentityScript();
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2) {
        // Fallback to direct OAuth 2.0 redirect (works even when ad-blockers block gsi/client)
        redirectToGoogleOAuth();
        return;
      }

      const tokenClient = oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'openid email profile',
        callback: async (tokenResponse) => {
          if (tokenResponse.error || !tokenResponse.access_token) {
            setGoogleLoading(false);
            if (tokenResponse.error !== 'access_denied') {
              setError(tokenResponse.error_description || 'Google sign-in was not completed.');
            }
            return;
          }

          try {
            const loggedUser = await loginWithGoogle({ access_token: tokenResponse.access_token });
            useCart.getState().fetch();
            toast.success(`Welcome, ${loggedUser.name}!`);
            closeAuthModal();
          } catch (err) {
            setError(getErrorMessage(err, 'Could not sign in with Google. Please try again.'));
          } finally {
            setGoogleLoading(false);
          }
        },
        error_callback: (err) => {
          if (err?.type === 'popup_failed_to_open') {
            redirectToGoogleOAuth();
            return;
          }
          setGoogleLoading(false);
          if (err?.type !== 'popup_closed') {
            setError('Google sign-in popup was blocked or closed. Please allow popups and try again.');
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch {
      // Ad-blocker or privacy extension blocked accounts.google.com/gsi/client:
      // seamlessly fall back to standard Google OAuth 2.0 redirect (no third-party JS needed).
      redirectToGoogleOAuth();
    }
  };

  const isOtpStep =
    (mode === 'register' && registerStep === 'otp') ||
    (mode === 'forgot' && forgotStep === 'otp');

  const showGoogleSection =
    mode === 'login' || (mode === 'register' && registerStep === 'details');

  const headerTitle =
    mode === 'login'
      ? 'Welcome Back'
      : mode === 'register'
      ? registerStep === 'otp'
        ? 'Verify Your Email'
        : 'Create an Account'
      : forgotStep === 'email'
      ? 'Forgot Password?'
      : forgotStep === 'otp'
      ? 'Enter Reset Code'
      : 'Set New Password';

  const headerSubtitle =
    mode === 'login'
      ? 'Sign in to access your orders, track shipments, and sync your cart.'
      : mode === 'register'
      ? registerStep === 'otp'
        ? `We sent a 6-digit verification code to ${otpTargetEmail || formData.email}.`
        : 'Join PhoneHub with email verification for secure checkout and warranty tracking.'
      : forgotStep === 'email'
      ? "Enter your account email and we'll send you a 6-digit verification code."
      : forgotStep === 'otp'
      ? `Enter the 6-digit password reset code sent to ${otpTargetEmail || formData.email}.`
      : 'Choose a strong new password (at least 8 characters) for your account.';

  return (
    <Modal open={authModal.open} onClose={closeAuthModal} size="md">
      <div className="space-y-5">
        {/* Header with Brand & Logo */}
        <div className="text-center space-y-2 pt-1">
          <div className="inline-flex items-center justify-center gap-2 mb-1">
            <img
              src="/phonehub_logo.png"
              alt="PhoneHub"
              className="h-8 w-auto object-contain"
            />
            <span className="font-extrabold text-xl tracking-tight text-zinc-950">
              Phone<span className="text-red-600">Hub</span>
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-950 tracking-tight">
            {headerTitle}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 max-w-sm mx-auto">
            {headerSubtitle}
          </p>

          {/* Reason Banner */}
          {authModal.reason && mode !== 'forgot' && !isOtpStep && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-md bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs">
              <KeyRound className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>{authModal.reason}</span>
            </div>
          )}
        </div>

        {/* Segmented Tab Switcher (Sign In / Create Account) */}
        {mode !== 'forgot' && registerStep === 'details' && (
          <div className="grid grid-cols-2 p-1 bg-zinc-100 rounded-lg border border-zinc-200/80">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 text-xs sm:text-sm font-bold rounded-md transition-all duration-200 ${
                mode === 'login'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-950'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 text-xs sm:text-sm font-bold rounded-md transition-all duration-200 ${
                mode === 'register'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-950'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {/* Info / Success Notification */}
        {infoNotice && !error && (
          <div className="flex items-start gap-2.5 p-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{infoNotice}</span>
          </div>
        )}

        {/* Error Notification */}
        {error && (
          <div className="flex items-start gap-2.5 p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md animate-fade-in">
            <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {/* Continue with Google Button */}
        {showGoogleSection && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={googleLoading || loading}
              className="w-full h-11 flex items-center justify-center gap-3 rounded-md border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800 shadow-2xs hover:bg-zinc-50 hover:border-zinc-400 active:scale-[0.99] disabled:opacity-60 disabled:cursor-wait transition cursor-pointer"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-zinc-600" />
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.97-1.07 7.96-2.91l-3.88-3.03c-1.08.72-2.46 1.16-4.08 1.16-3.13 0-5.78-2.11-6.73-4.96H1.24v3.13C3.26 21.36 7.33 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.26c-.25-.72-.38-1.49-.38-2.26s.13-1.54.38-2.26V6.61H1.24C.45 8.18 0 9.94 0 12s.45 3.82 1.24 5.39l4.03-3.13z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.96 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.24 6.61l4.03 3.13c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
              )}
              <span>
                {googleLoading
                  ? 'Connecting to Google...'
                  : mode === 'login'
                  ? 'Continue with Google'
                  : 'Sign up with Google'}
              </span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-zinc-200" />
              <span className="bg-white px-3 text-[11px] font-medium uppercase tracking-wider text-zinc-400 shrink-0">
                or continue with email
              </span>
              <div className="w-full border-t border-zinc-200" />
            </div>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* OTP Verification View (shared by Register Step 2 & Forgot Password Step 2) */}
          {isOtpStep && (
            <div className="space-y-4">
              <div className="rounded-lg bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="h-4 w-4 text-zinc-500 shrink-0" />
                  <span className="text-xs font-semibold text-zinc-800 truncate">
                    {otpTargetEmail || formData.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoNotice(null);
                    if (mode === 'register') setRegisterStep('details');
                    else setForgotStep('email');
                  }}
                  className="text-xs font-bold text-zinc-600 hover:text-zinc-950 shrink-0"
                >
                  Change
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-2">
                  6-Digit Verification Code <span className="text-red-500">*</span>
                </label>
                <OtpBoxes value={otpCode} onChange={setOtpCode} disabled={loading} />
                <p className="mt-2 text-[11px] text-zinc-400">
                  Check your inbox (and spam folder). Code expires in 10 minutes.
                </p>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-zinc-500">Didn&apos;t receive the code?</span>
                <button
                  type="button"
                  disabled={cooldown > 0 || resending}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1.5 font-bold text-zinc-950 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                  {cooldown > 0 ? `Resend in ${cooldown}s` : resending ? 'Sending...' : 'Resend Code'}
                </button>
              </div>
            </div>
          )}

          {/* Register Step 1: Full Name */}
          {mode === 'register' && registerStep === 'details' && (
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                Full Name <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Sreng Sophea"
                  className="w-full rounded-md border border-zinc-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5 transition"
                />
              </div>
            </div>
          )}

          {/* Email Field (Login, Register Details, Forgot Step 1) */}
          {(mode === 'login' ||
            (mode === 'register' && registerStep === 'details') ||
            (mode === 'forgot' && forgotStep === 'email')) && (
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                Email Address <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="name@example.com"
                  className="w-full rounded-md border border-zinc-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5 transition"
                />
              </div>
            </div>
          )}

          {/* Register Step 1: Phone */}
          {mode === 'register' && registerStep === 'details' && (
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                Phone Number <span className="text-zinc-400 font-normal">(Optional)</span>
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type="tel"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+855 87 656 560"
                  className="w-full rounded-md border border-zinc-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5 transition"
                />
              </div>
            </div>
          )}

          {/* Password Field (Login, Register Details, Forgot Step 3) */}
          {(mode === 'login' ||
            (mode === 'register' && registerStep === 'details') ||
            (mode === 'forgot' && forgotStep === 'reset')) && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  {mode === 'forgot' ? 'New Password' : 'Password'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-zinc-500 hover:text-zinc-950 transition cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-zinc-300 bg-white pl-10 pr-10 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs outline-none focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 focus:outline-none p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {showPasswordConfirm && (
                <p className="mt-1 text-[11px] text-zinc-400">Must be at least 8 characters</p>
              )}
            </div>
          )}

          {/* Confirm Password Field (Register Details & Forgot Step 3) */}
          {showPasswordConfirm && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  {mode === 'forgot' ? 'Confirm New Password' : 'Confirm Password'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                {passwordsMatch && (
                  <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                    <CheckCircle2 className="h-3 w-3" /> Passwords match
                  </span>
                )}
                {passwordsMismatch && (
                  <span className="text-[11px] font-semibold text-red-500">
                    Passwords do not match
                  </span>
                )}
              </div>
              <div className="relative">
                <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={formData.password_confirmation}
                  onChange={(e) =>
                    setFormData({ ...formData, password_confirmation: e.target.value })
                  }
                  placeholder="••••••••"
                  className={`w-full rounded-md border bg-white pl-10 pr-10 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs outline-none transition ${
                    passwordsMismatch
                      ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
                      : 'border-zinc-300 focus:border-zinc-950 focus:ring-4 focus:ring-zinc-950/5'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 focus:outline-none p-1"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'login' && (
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-zinc-950"
                />
                <span>Remember this device</span>
              </label>
            </div>
          )}

          {/* Submit Action Button */}
          <Button
            type="submit"
            loading={loading}
            size="lg"
            className="w-full h-11 font-bold text-sm bg-zinc-950 hover:bg-zinc-800 text-white rounded-md shadow-sm transition-all active:scale-[0.98] gap-2 mt-2"
          >
            {mode === 'login' ? (
              <>
                <span>Sign In to PhoneHub</span>
                <ArrowRight className="h-4 w-4" />
              </>
            ) : mode === 'register' ? (
              registerStep === 'details' ? (
                <>
                  <Mail className="h-4 w-4" />
                  <span>Send Verification Code</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <span>Verify &amp; Create Account</span>
                </>
              )
            ) : forgotStep === 'email' ? (
              <>
                <Mail className="h-4 w-4" />
                <span>Send Reset Code</span>
              </>
            ) : forgotStep === 'otp' ? (
              <>
                <ShieldCheck className="h-4 w-4" />
                <span>Verify Code</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Reset Password</span>
              </>
            )}
          </Button>

          {/* Footer Switching Hint */}
          <div className="pt-2 text-center text-xs text-zinc-500">
            {mode === 'forgot' ? (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 font-bold text-zinc-950 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </button>
            ) : mode === 'login' ? (
              <p>
                New to PhoneHub?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-bold text-zinc-950 hover:underline"
                >
                  Create an account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-bold text-zinc-950 hover:underline"
                >
                  Sign in here
                </button>
              </p>
            )}
          </div>
        </form>

        {/* Security Trust Micro-Footer */}
        <div className="border-t border-zinc-100 pt-3 text-center">
          <p className="text-[11px] text-zinc-400 flex items-center justify-center gap-1.5">
            <Lock className="h-3 w-3 text-zinc-400" />
            <span>256-Bit SSL Encrypted • Authentic 1-Year Warranty Included</span>
          </p>
        </div>
      </div>
    </Modal>
  );
}
