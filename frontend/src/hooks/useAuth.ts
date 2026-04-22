import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export type AppRole = "admin" | "customer";

export type AppUser = {
  email: string;
  name: string;
  phone: string;
  role: string;
  roles: AppRole[];
  address?: string;
  city?: string;
  state?: string;
  zip_code?: string;
  payment_method?: string;
  payment_last4?: string;
  payment_card_name?: string;
  payment_exp?: string;
  payment_brand?: string;
  paypal_email?: string;
  preferred_category?: string;
  anime_affinity?: boolean;
  loyalty_status?: string;
  order_count?: number;
  total_spend?: number;
  anniversary_gift_available?: boolean;
  available_coupons?: {
    code: string;
    label: string;
    description?: string;
    value?: number;
    expires_at?: string | null;
    used?: boolean;
  }[];
};

type MeResponse = { ok: boolean; user: AppUser | null };

export function useAuth() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<MeResponse>("/api/auth/me", { method: "GET" });
      const nextUser = data.user ?? null;
      setUser(nextUser);
      return nextUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const roles = user?.roles ?? [];
  const hasRole = (r: AppRole) => roles.includes(r);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.clear();
      window.location.href = '/';
    }
  };

  return { user, roles, loading, hasRole, signOut, refresh };
}
