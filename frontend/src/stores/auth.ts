import { create } from 'zustand';
import api, { TOKEN_KEY, getGuestSessionId } from '@/lib/api';
import type { User } from '@/types';
import { isStaff } from '@/lib/format';

export type AuthModalMode = 'login' | 'register' | 'forgot';

export interface OtpSendResult {
  email: string;
  expires_in: number;
  resend_after: number;
  message: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  initialized: boolean;
  authModal: { open: boolean; mode: AuthModalMode; reason?: string };
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  loginWithGoogle: (payload: { access_token?: string; credential?: string }) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    password_confirmation: string;
  }) => Promise<User>;
  sendRegisterOtp: (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    password_confirmation: string;
  }) => Promise<OtpSendResult>;
  verifyRegisterOtp: (email: string, otp: string) => Promise<User>;
  sendForgotPasswordOtp: (email: string) => Promise<OtpSendResult>;
  verifyForgotPasswordOtp: (email: string, otp: string) => Promise<string>;
  resetPasswordWithOtp: (payload: {
    email: string;
    otp: string;
    password: string;
    password_confirmation: string;
  }) => Promise<string>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  openAuthModal: (mode?: AuthModalMode, reason?: string) => void;
  closeAuthModal: () => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  token: localStorage.getItem(TOKEN_KEY),
  initialized: false,
  authModal: { open: false, mode: 'login' },

  init: async () => {
    if (!get().token) {
      set({ initialized: true });
      return;
    }
    try {
      const { data } = await api.get('/auth/user');
      const user = data.data;

      // If customer session contains an administrator account, purge it from customer store
      if (isStaff(user?.role)) {
        localStorage.removeItem(TOKEN_KEY);
        set({ user: null, token: null, initialized: true });
        return;
      }

      set({ user, initialized: true });
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      set({ user: null, token: null, initialized: true });
    }
  },

  login: async (email, password) => {
    const { data } = await api.post('/auth/login', {
      email: email.trim(),
      password,
      guest_session_id: getGuestSessionId(),
    });
    const user = data.data.user;

    // Explicitly prevent administrator accounts from logging into customer store
    if (isStaff(user.role)) {
      if (data.data.token) {
        api.post('/auth/logout', {}, {
          headers: { Authorization: `Bearer ${data.data.token}` },
        }).catch(() => {});
      }
      throw new Error('Incorrect email or password. Please try again.');
    }

    localStorage.setItem(TOKEN_KEY, data.data.token);
    set({ user: data.data.user, token: data.data.token });
    return data.data.user;
  },

  loginWithGoogle: async (payload) => {
    const { data } = await api.post('/auth/google', {
      ...payload,
      guest_session_id: getGuestSessionId(),
    });
    const user = data.data.user;

    if (isStaff(user.role)) {
      if (data.data.token) {
        api.post('/auth/logout', {}, {
          headers: { Authorization: `Bearer ${data.data.token}` },
        }).catch(() => {});
      }
      throw new Error('Incorrect email or password. Please try again.');
    }

    localStorage.setItem(TOKEN_KEY, data.data.token);
    set({ user: data.data.user, token: data.data.token });
    return data.data.user;
  },

  register: async (payload) => {
    const { data } = await api.post('/auth/register', { ...payload, guest_session_id: getGuestSessionId() });
    localStorage.setItem(TOKEN_KEY, data.data.token);
    set({ user: data.data.user, token: data.data.token });
    return data.data.user;
  },

  sendRegisterOtp: async (payload) => {
    const { data } = await api.post('/auth/register/send-otp', {
      name: payload.name.trim(),
      email: payload.email.trim(),
      phone: payload.phone?.trim() || undefined,
      password: payload.password,
      password_confirmation: payload.password_confirmation,
    });
    return {
      email: data.data?.email || payload.email.trim().toLowerCase(),
      expires_in: data.data?.expires_in ?? 600,
      resend_after: data.data?.resend_after ?? 60,
      message: data.message || 'Verification code sent to your email.',
    };
  },

  verifyRegisterOtp: async (email, otp) => {
    const { data } = await api.post('/auth/register/verify-otp', {
      email: email.trim(),
      otp: otp.trim(),
      guest_session_id: getGuestSessionId(),
    });
    localStorage.setItem(TOKEN_KEY, data.data.token);
    set({ user: data.data.user, token: data.data.token });
    return data.data.user;
  },

  sendForgotPasswordOtp: async (email) => {
    const { data } = await api.post('/auth/forgot-password/send-otp', {
      email: email.trim(),
    });
    return {
      email: data.data?.email || email.trim().toLowerCase(),
      expires_in: data.data?.expires_in ?? 600,
      resend_after: data.data?.resend_after ?? 60,
      message: data.message || 'Password reset code sent to your email.',
    };
  },

  verifyForgotPasswordOtp: async (email, otp) => {
    const { data } = await api.post('/auth/forgot-password/verify-otp', {
      email: email.trim(),
      otp: otp.trim(),
    });
    return data.message || 'Verification code confirmed.';
  },

  resetPasswordWithOtp: async (payload) => {
    const { data } = await api.post('/auth/forgot-password/reset', {
      email: payload.email.trim(),
      otp: payload.otp.trim(),
      password: payload.password,
      password_confirmation: payload.password_confirmation,
    });
    return data.message || 'Your password has been reset successfully.';
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* token may already be invalid */
    }
    localStorage.removeItem(TOKEN_KEY);
    set({ user: null, token: null });
  },

  setUser: (user) => set({ user }),
  openAuthModal: (mode = 'login', reason) => set({ authModal: { open: true, mode, reason } }),
  closeAuthModal: () => set((s) => ({ authModal: { ...s.authModal, open: false } })),
}));

window.addEventListener('phonehub:unauthorized', () => {
  useAuth.setState({ user: null, token: null });
});
