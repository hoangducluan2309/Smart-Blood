import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  apiRequest,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession,
} from '../lib/api';
import type { AnyProfile, AuthUser, DonorProfile, HospitalProfile, UserRole } from '../types/api';

const PROFILE_STORAGE_KEY = 'smartblood_auth_profile';

export function getStoredProfile<T extends AnyProfile>(): T | null {
  const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setStoredProfile(profile: AnyProfile | null): void {
  if (profile) {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } else {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
  }
}

interface AuthContextValue {
  user: AuthUser | null;
  profile: AnyProfile | null;
  donorProfile: DonorProfile | null;
  hospitalProfile: HospitalProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (identifier: string, matKhau: string) => Promise<AuthUser>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
  refreshProfile: () => Promise<void>;
  updateDonorProfile: (data: {
    hoTen?: string;
    soDienThoai?: string;
    diaChi?: string;
    avatarUrl?: string | null;
  }) => Promise<DonorProfile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser<AuthUser>());
  const [profile, setProfile] = useState<AnyProfile | null>(() => getStoredProfile<AnyProfile>());

  useEffect(() => {
    const handleStorageChange = () => {
      setToken(getStoredToken());
      setUser(getStoredUser<AuthUser>());
      setProfile(getStoredProfile<AnyProfile>());
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: AuthUser; profile: AnyProfile | null }>('/api/v1/auth/me');
      if (res.data) {
        setUser(res.data.user);
        setStoredSession(getStoredToken() ?? '', res.data.user);
        setProfile(res.data.profile);
        setStoredProfile(res.data.profile);
      }
    } catch {
      // ignore
    }
  }, []);

  const login = useCallback(async (identifier: string, matKhau: string): Promise<AuthUser> => {
    const res = await apiRequest<{
      accessToken?: string;
      token?: string;
      user: AuthUser;
      profile?: AnyProfile | null;
    }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: { identifier, matKhau },
        auth: false,
      },
    );
    const accessToken = res.data.accessToken ?? res.data.token;
    if (!accessToken) {
      throw new Error('Máy chủ không trả về accessToken');
    }
    setStoredSession(accessToken, res.data.user);
    setStoredProfile(res.data.profile ?? null);
    setToken(accessToken);
    setUser(res.data.user);
    setProfile(res.data.profile ?? null);
    return res.data.user;
  }, []);

  const updateDonorProfileHandler = useCallback(
    async (data: {
      hoTen?: string;
      soDienThoai?: string;
      diaChi?: string;
      avatarUrl?: string | null;
    }): Promise<DonorProfile> => {
      const res = await apiRequest<DonorProfile>('/api/v1/donor/profile', {
        method: 'PATCH',
        body: data,
      });
      setProfile(res.data);
      setStoredProfile(res.data);
      return res.data;
    },
    [],
  );

  const logout = useCallback(() => {
    clearStoredSession();
    setStoredProfile(null);
    setToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => (user ? roles.includes(user.vaiTro) : false),
    [user],
  );

  const donorProfile = (user?.vaiTro === 'REGISTERED_DONOR' ? profile : null) as DonorProfile | null;
  const hospitalProfile = (user?.vaiTro === 'HOSPITAL_STAFF' ? profile : null) as HospitalProfile | null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      donorProfile,
      hospitalProfile,
      token,
      isAuthenticated: Boolean(token && user),
      login,
      logout,
      hasRole,
      refreshProfile,
      updateDonorProfile: updateDonorProfileHandler,
    }),
    [
      token,
      user,
      profile,
      donorProfile,
      hospitalProfile,
      login,
      logout,
      hasRole,
      refreshProfile,
      updateDonorProfileHandler,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
