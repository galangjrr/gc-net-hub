"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Lock, Check, Eye, EyeOff, Loader2, ArrowRight } from "lucide-react";

const isPublicPath = (p: string) =>
  p === "/" ||
  p === "/specs" ||
  p === "/member" ||
  p === "/booking" ||
  p.startsWith("/booking/") ||
  p === "/bayar" ||
  p.startsWith("/bayar/") ||
  p === "/login";

export default function PinGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [unlocked, setUnlocked] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    if (isPublicPath(pathname)) {
      setCheckingAuth(false);
      return;
    }

    async function verifySession() {
      try {
        const res = await fetch("/api/auth/verify", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated) {
            setUnlocked(true);
          } else {
            setUnlocked(false);
            document.cookie = "admin_unlocked=; path=/; max-age=0";
          }
        } else {
          setUnlocked(false);
          document.cookie = "admin_unlocked=; path=/; max-age=0";
        }
      } catch {
        setUnlocked(false);
      } finally {
        setCheckingAuth(false);
      }
    }

    verifySession();
  }, [pathname]);

  const handleUnlock = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError("Username dan password wajib diisi.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password: password.trim(), rememberMe }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUnlocked(true);
        setError(null);
      } else {
        setError(data?.error || "Username atau password salah.");
        setPassword("");
      }
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  };

  if (isPublicPath(pathname)) {
    return <>{children}</>;
  }

  if (checkingAuth) {
    return (
      <div className="flex-1 min-h-[100dvh] bg-gc-bg flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={24} className="text-gc-accent animate-spin" />
          <span className="text-xs text-gc-muted font-semibold">Memverifikasi sesi operasional...</span>
        </div>
      </div>
    );
  }

  if (unlocked) {
    return <>{children}</>;
  }

  return (
    <div className="flex-1 min-h-[100dvh] bg-gc-bg text-gc-ink flex items-center justify-center p-4">
      <div className="rounded-xl bg-gc-panel border border-gc-line p-6 sm:p-8 w-full max-w-sm shadow-sm space-y-5">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-gc-line">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/gcnet/animated/gc-logo-animated.svg"
              alt="GC Net Logo"
              width={42}
              height={42}
              className="w-[42px] h-[42px] shrink-0"
            />
            <div className="min-w-0">
              <img
                src="/gcnet/brand/wordmark-sidebar-horizontal.svg?v=2"
                alt="GC Net"
                className="h-4 w-auto block dark:hidden"
              />
              <img
                src="/gcnet/brand/wordmark-sidebar-horizontal-dark.svg?v=2"
                alt="GC Net"
                className="h-4 w-auto hidden dark:block"
              />
              <h1 className="text-base font-extrabold text-gc-ink tracking-tight mt-1">Akses Operasional</h1>
              <p className="text-xs text-gc-muted">Masukkan akun operator atau admin</p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
            <Lock size={16} aria-hidden="true" />
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-gc-red-soft border border-gc-red/30 text-xs text-gc-red font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleUnlock} className="space-y-4">
          <div>
            <label htmlFor="pin-username" className="block text-xs font-bold text-gc-ink mb-1.5">
              Username
            </label>
            <input
              id="pin-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username staf"
              autoComplete="username"
              className="tactical-input h-11"
            />
          </div>

          <div>
            <label htmlFor="pin-password" className="block text-xs font-bold text-gc-ink mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="pin-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="tactical-input h-11 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer py-1 select-none group">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            <span
              aria-hidden="true"
              className={`w-4 h-4 rounded border flex items-center justify-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-gc-marka ${
                rememberMe
                  ? "border-gc-accent bg-gc-accent text-gc-on-accent"
                  : "border-gc-line-focus bg-gc-soft group-hover:border-gc-accent"
              }`}
            >
              {rememberMe && <Check size={12} strokeWidth={3} />}
            </span>
            <span className="text-xs text-gc-muted group-hover:text-gc-ink transition font-semibold">
              Biarkan saya tetap masuk
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <>
                <span>Buka Kunci</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
