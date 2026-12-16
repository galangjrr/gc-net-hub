"use client";

import { useState, useEffect } from "react";
import { Lock, Check, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";

function safeNextPath(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next") || "";
    if (next.startsWith("/") && !next.startsWith("//") && next !== "/login") {
      return next;
    }
  } catch {
    // ignore
  }
  return "/data-booking";
}

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/verify", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.authenticated) {
          window.location.href = safeNextPath();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg("");

    if (!username.trim() || !password.trim()) {
      setErrorMsg("Username dan password wajib diisi.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
          rememberMe,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        window.location.href = safeNextPath();
      } else {
        setErrorMsg(data.error || "Username atau password salah.");
        setPassword("");
        setLoading(false);
      }
    } catch {
      setErrorMsg("Gagal terhubung ke server. Cek koneksi lalu coba lagi.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gc-bg text-gc-ink flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-xl bg-gc-panel border border-gc-line p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-3 pb-5 border-b border-gc-line">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/gcnet/animated/gc-logo-animated.svg"
              alt="GC Net Logo"
              width={44}
              height={44}
              className="w-11 h-11 shrink-0"
            />
            <div className="min-w-0">
              <img
                src="/gcnet/brand/wordmark-sidebar-horizontal.svg?v=2"
                alt="GC Net"
                className="h-5 w-auto block dark:hidden"
              />
              <img
                src="/gcnet/brand/wordmark-sidebar-horizontal-dark.svg?v=2"
                alt="GC Net"
                className="h-5 w-auto hidden dark:block"
              />
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-gc-ink mt-1">
                Login Staf
              </h1>
              <p className="text-xs text-gc-muted">
                Akses kasir dan antrean PC
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
            <Lock size={17} aria-hidden="true" />
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs sm:text-sm font-semibold"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="op-username"
              className="block text-xs font-bold text-gc-ink mb-1.5"
            >
              Username Staf
            </label>
            <input
              id="op-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              required
              className="tactical-input h-11"
            />
          </div>

          <div>
            <label
              htmlFor="op-password"
              className="block text-xs font-bold text-gc-ink mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="op-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                autoComplete="current-password"
                required
                className="tactical-input h-11 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer py-1 select-none group">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="sr-only peer"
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
            <span className="text-xs font-semibold text-gc-muted group-hover:text-gc-ink transition">
              Ingat sesi selama 30 hari
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-sm inline-flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <>
                <span>Masuk</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-gc-line flex items-center justify-between text-xs text-gc-muted">
          <span>Lupa akun? Hubungi pemilik</span>
          <Link
            href="/"
            className="font-bold text-gc-accent hover:text-gc-accent-hover transition shrink-0 ml-3"
          >
            Portal Depan
          </Link>
        </div>
      </div>
    </div>
  );
}
