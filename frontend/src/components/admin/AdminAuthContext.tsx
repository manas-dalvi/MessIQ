"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { apiClient } from "@/lib/api-client";
import type { AuthenticatedUser } from "@/lib/types";

interface AdminAuthContextValue {
  user: AuthenticatedUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/admin/login";

  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState<boolean>(!isLoginPage);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.me();
      if (res.user.role !== "admin") {
        setUser(null);
        router.replace("/admin/login");
        return;
      }
      setUser(res.user);
    } catch {
      setUser(null);
      if (!isLoginPage) {
        router.replace("/admin/login");
      }
    } finally {
      setLoading(false);
    }
  }, [isLoginPage, router]);

  useEffect(() => {
    if (isLoginPage) {
      return;
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void refreshUser();
      }
    });
    return () => {
      active = false;
    };
  }, [isLoginPage, refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      setUser(null);
      router.replace("/admin/login");
    }
  }, [router]);

  return (
    <AdminAuthContext.Provider value={{ user, loading, refreshUser, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth must be used inside AdminAuthProvider");
  }
  return ctx;
}
