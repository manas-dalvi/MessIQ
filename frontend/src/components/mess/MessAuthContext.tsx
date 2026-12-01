"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { messClient } from "@/lib/mess-client";
import type { AuthenticatedUser } from "@/lib/types";

interface MessAuthContextValue {
  user: AuthenticatedUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const MessAuthContext = createContext<MessAuthContextValue | null>(null);

export function MessAuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/mess/login";

  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState<boolean>(!isLoginPage);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const res = await messClient.me();
      if (res.user.role !== "mess_staff" && res.user.role !== "admin") {
        setUser(null);
        router.replace("/mess/login");
        return;
      }
      setUser(res.user);
    } catch {
      setUser(null);
      if (!isLoginPage) {
        router.replace("/mess/login");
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
      await messClient.logout();
    } finally {
      setUser(null);
      router.replace("/mess/login");
    }
  }, [router]);

  return (
    <MessAuthContext.Provider value={{ user, loading, refreshUser, logout }}>
      {children}
    </MessAuthContext.Provider>
  );
}

export function useMessAuth(): MessAuthContextValue {
  const ctx = useContext(MessAuthContext);
  if (!ctx) {
    throw new Error("useMessAuth must be used within MessAuthProvider");
  }
  return ctx;
}
