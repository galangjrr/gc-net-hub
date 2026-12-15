"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";

export default function AuthButton() {
  const [showLogin, setShowLogin] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "O" || e.key === "o" || e.key === "L" || e.key === "l")) {
        e.preventDefault();
        setShowLogin(prev => !prev);
      } else if (e.key === "Escape") {
        setShowLogin(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleLogin = async () => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, rememberMe: true })
      });
      if (res.ok) {
        setShowLogin(false);
        window.location.href = "/data-booking";
      } else {
        setLoginError(true);
        setPassword("");
      }
    } catch {
      setLoginError(true);
      setPassword("");
    }
  };

  if (!mounted) return null;

  return (
    <AnimatePresence>
      {showLogin && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-login-title"
          onClick={(e) => { if (e.target === e.currentTarget) setShowLogin(false); }}
          className="fixed inset-0 z-[100] bg-[#343b58]/40 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-7 max-w-sm w-full relative shadow-2xl"
          >
            <button
              type="button"
              aria-label="Tutup dialog login"
              onClick={() => { setShowLogin(false); setLoginError(false); setUsername(""); setPassword(""); }}
              className="absolute top-4 right-4 text-gc-muted hover:text-gc-ink hover:bg-gc-soft transition-colors p-1.5 rounded-lg"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-2.5 mb-2">
              <img
                src="/gcnet/brand/logo-mark.svg"
                alt=""
                width={28}
                height={28}
                className="w-7 h-7 shrink-0"
              />
              <h2 id="admin-login-title" className="text-lg font-extrabold tracking-tight text-gc-ink">
                Login Operator
              </h2>
            </div>
            <p className="text-xs text-gc-muted font-semibold mb-5">
              Akses menu kasir dan manajemen antrean
            </p>

            <div className="space-y-3.5">
              <input
                type="text"
                placeholder="Username"
                aria-label="Username admin"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className={`tactical-input ${loginError ? 'border-gc-red text-gc-red' : ''}`}
              />
              <input
                type="password"
                placeholder="Password"
                aria-label="Password admin"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleLogin()}
                className={`tactical-input ${loginError ? 'border-gc-red text-gc-red' : ''}`}
              />
              {loginError && (
                <p role="alert" className="text-xs text-gc-red font-bold text-center">
                  Username atau password salah
                </p>
              )}
              <button
                type="button"
                onClick={handleLogin}
                className="w-full h-10 flex items-center justify-center gap-2 px-4 bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent rounded-lg transition active:scale-[0.98] font-bold text-sm mt-1"
              >
                Masuk
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
