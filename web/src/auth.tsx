import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, getToken, setToken, ApiError } from "./api";

export type User = {
  id: string;
  profile_id: string;
  email: string;
  phone: string;
  full_name: string;
  email_verified: boolean;
  phone_verified: boolean;
  kyc_tier: number;
  kyc_status: string;
  loyalty_level: string;
  loyalty_points: number;
  has_pin?: boolean;
  role?: string;
  country?: string;
};

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: any) => Promise<any>;
  verifyOtp: (userId: string, emailCode: string, phoneCode: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem("sb_user");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const persist = (u: User | null) => {
    setUser(u);
    if (u) localStorage.setItem("sb_user", JSON.stringify(u));
    else localStorage.removeItem("sb_user");
  };

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const me = await api.get<User>("/auth/me");
      persist(me);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) persist(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (identifier: string, password: string) => {
    const data = await api.post("/auth/login", { identifier, password });
    setToken(data.access_token);
    persist(data.user);
  };

  const register = async (payload: any) => {
    return api.post("/auth/register", payload);
  };

  const verifyOtp = async (userId: string, email_code: string, phone_code: string) => {
    const data = await api.post("/auth/verify-otp", { user_id: userId, email_code, phone_code });
    if (data.access_token) {
      setToken(data.access_token);
      persist(data.user);
    }
  };

  const logout = () => {
    setToken(null);
    persist(null);
  };

  return <Ctx.Provider value={{ user, loading, login, register, verifyOtp, logout, refresh }}>{children}</Ctx.Provider>;
}
