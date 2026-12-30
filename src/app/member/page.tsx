"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  User, 
  Mail, 
  Lock, 
  Phone, 
  ArrowRight, 
  CheckCircle2, 
  AlertCircle, 
  LogOut, 
  ShieldCheck, 
  Sparkles, 
  Gamepad2, 
  Clock, 
  CreditCard,
  Eye,
  EyeOff,
  Pencil,
  X,
  Key,
  Trophy,
  Zap,
  Flame,
  Award,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Gift,
  Headphones,
  LogIn,
  UserPlus
} from "lucide-react";
import Link from "next/link";
import Script from "next/script";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

type GoogleGsiWindow = Window & {
  google?: {
    accounts?: {
      id?: {
        initialize: (cfg: {
          client_id: string;
          nonce?: string;
          callback: (res: { credential?: string }) => void;
          ux_mode?: "popup" | "redirect";
          use_fedcm_for_prompt?: boolean;
        }) => void;
        renderButton: (
          el: HTMLElement,
          opts: {
            type?: "standard" | "icon";
            theme?: "outline" | "filled_blue" | "filled_black";
            size?: "large" | "medium" | "small";
            text?: "signin_with" | "signup_with" | "continue_with" | "signin";
            shape?: "rectangular" | "pill" | "circle" | "square";
            width?: number;
            locale?: string;
          }
        ) => void;
      };
    };
  };
};

async function generateGoogleNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const hashBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}

interface MemberProfile {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  phone: string | null;
  balance: number;
  gc_user_id: string | null;
  has_pc_password?: boolean;
  created_at: string;
}

interface MemberBooking {
  id: string;
  pc_id: string;
  paket_id: string;
  player_name: string;
  status: string;
  created_at: string;
  pcs?: { name: string; type: string };
  pakets?: { name: string; price: number; duration_hours: number };
}

interface TierConfig {
  name: string;
  title: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  min: number;
  max: number;
  nextTier: string | null;
  nextThreshold: number | null;
  perks: string[];
}

const CAT_AVATARS = [
  "/gcnet/images/avatars/avatar-cat-1.png",
  "/gcnet/images/avatars/avatar-cat-2.png",
  "/gcnet/images/avatars/avatar-cat-3.png",
  "/gcnet/images/avatars/avatar-cat-4.png",
] as const;

function getMemberAvatar(seed?: string | null): string {
  if (!seed) return CAT_AVATARS[0];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CAT_AVATARS[hash % CAT_AVATARS.length];
}

function calculateTier(balance: number): TierConfig {
  const safeBalance = Math.max(0, balance || 0);

  if (safeBalance <= 50000) {
    return {
      name: "BRONZE",
      title: "Starter",
      badgeBg: "bg-gc-postpay-fill",
      badgeText: "text-gc-postpay",
      badgeBorder: "border-gc-postpay/35",
      min: 0,
      max: 50000,
      nextTier: "SILVER",
      nextThreshold: 50000,
      perks: [
        "Akses standard billing",
        "Booking PC online",
        "Simpan sisa durasi main"
      ]
    };
  }

  if (safeBalance <= 150000) {
    return {
      name: "SILVER",
      title: "Scout",
      badgeBg: "bg-gc-soft",
      badgeText: "text-gc-ink",
      badgeBorder: "border-gc-line-focus",
      min: 50000,
      max: 150000,
      nextTier: "GOLD",
      nextThreshold: 150000,
      perks: [
        "Bebas antrean kasir",
        "Notifikasi WhatsApp giliran",
        "Prioritas PC standard"
      ]
    };
  }

  if (safeBalance <= 350000) {
    return {
      name: "GOLD",
      title: "Striker",
      badgeBg: "bg-gc-postpay-fill",
      badgeText: "text-gc-postpay",
      badgeBorder: "border-gc-marka/50",
      min: 150000,
      max: 350000,
      nextTier: "PLATINUM",
      nextThreshold: 350000,
      perks: [
        "Akses bilik PC VIP",
        "Badge rank di layar PC",
        "Prioritas antrean kasir"
      ]
    };
  }

  if (safeBalance <= 700000) {
    return {
      name: "PLATINUM",
      title: "Elite",
      badgeBg: "bg-gc-accent/15",
      badgeText: "text-gc-accent",
      badgeBorder: "border-gc-accent/35",
      min: 350000,
      max: 700000,
      nextTier: "DIAMOND",
      nextThreshold: 700000,
      perks: [
        "Prioritas penuh booking PC",
        "Akses bilik PC VIP",
        "Layanan kasir prioritas"
      ]
    };
  }

  return {
    name: "DIAMOND",
    title: "Champion",
    badgeBg: "bg-gc-prepay-fill",
    badgeText: "text-gc-prepay",
    badgeBorder: "border-gc-prepay/35",
    min: 700000,
    max: 1000000,
    nextTier: null,
    nextThreshold: null,
    perks: [
      "Akses bebas seluruh workstation PC",
      "Layanan prioritas operator kasir",
      "Badge champion eksklusif",
      "Prioritas antrean utama"
    ]
  };
}

interface RankRoadmapItem {
  name: string;
  title: string;
  threshold: number;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

const ALL_RANKS: RankRoadmapItem[] = [
  { name: "BRONZE", title: "Starter", threshold: 0, badgeBg: "bg-gc-postpay-fill", badgeText: "text-gc-postpay", badgeBorder: "border-gc-postpay/35" },
  { name: "SILVER", title: "Scout", threshold: 50000, badgeBg: "bg-gc-soft", badgeText: "text-gc-ink", badgeBorder: "border-gc-line-focus" },
  { name: "GOLD", title: "Striker", threshold: 150000, badgeBg: "bg-gc-postpay-fill", badgeText: "text-gc-postpay", badgeBorder: "border-gc-marka/50" },
  { name: "PLATINUM", title: "Elite", threshold: 350000, badgeBg: "bg-gc-accent/15", badgeText: "text-gc-accent", badgeBorder: "border-gc-accent/35" },
  { name: "DIAMOND", title: "Champion", threshold: 700000, badgeBg: "bg-gc-prepay-fill", badgeText: "text-gc-prepay", badgeBorder: "border-gc-prepay/35" },
];

interface DailyQuestItem {
  id: string;
  tag: string;
  title: string;
  desc: string;
  icon: any;
  status: "completed" | "in_progress";
  progressCurrent: number;
  progressMax: number;
  rewardExp: number;
  theme: {
    accent: string;
    bgCard: string;
    border: string;
    borderActive: string;
    glow: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
    iconBg: string;
    iconText: string;
    barColor: string;
    tagColor: string;
  };
}

const DAILY_QUESTS: DailyQuestItem[] = [
  {
    id: "quest-1",
    tag: "SELESAI",
    title: "Login Harian",
    desc: "Masuk ke akun member dan aktifkan sesi bermain hari ini.",
    icon: CheckCircle2,
    status: "completed",
    progressCurrent: 1,
    progressMax: 1,
    rewardExp: 50,
    theme: {
      accent: "text-gc-prepay",
      bgCard: "bg-gc-panel",
      border: "border-gc-line",
      borderActive: "border-gc-prepay shadow-md",
      glow: "bg-gc-prepay/15",
      badgeBg: "bg-gc-prepay-fill",
      badgeText: "text-gc-prepay",
      badgeBorder: "border-gc-prepay/30",
      iconBg: "bg-gc-prepay-fill",
      iconText: "text-gc-prepay",
      barColor: "bg-gc-prepay",
      tagColor: "text-gc-prepay",
    }
  },
  {
    id: "quest-2",
    tag: "TANTANGAN",
    title: "Top Up Saldo",
    desc: "Isi ulang saldo deposit minimal Rp 20.000 langsung di kasir.",
    icon: Zap,
    status: "in_progress",
    progressCurrent: 0,
    progressMax: 1,
    rewardExp: 150,
    theme: {
      accent: "text-gc-postpay",
      bgCard: "bg-gc-panel",
      border: "border-gc-line",
      borderActive: "border-gc-postpay shadow-md",
      glow: "bg-gc-postpay/15",
      badgeBg: "bg-gc-postpay-fill",
      badgeText: "text-gc-postpay",
      badgeBorder: "border-gc-postpay/30",
      iconBg: "bg-gc-postpay-fill",
      iconText: "text-gc-postpay",
      barColor: "bg-gc-postpay",
      tagColor: "text-gc-postpay",
    }
  },
  {
    id: "quest-3",
    tag: "PAKET MALAM",
    title: "Sesi Begadang",
    desc: "Pesan paket billing malam warnet mulai pukul 21.00 WIB ke atas.",
    icon: Flame,
    status: "in_progress",
    progressCurrent: 0,
    progressMax: 1,
    rewardExp: 200,
    theme: {
      accent: "text-gc-accent",
      bgCard: "bg-gc-panel",
      border: "border-gc-line",
      borderActive: "border-gc-accent shadow-md",
      glow: "bg-gc-accent/15",
      badgeBg: "bg-gc-soft",
      badgeText: "text-gc-accent",
      badgeBorder: "border-gc-accent/30",
      iconBg: "bg-gc-soft",
      iconText: "text-gc-accent",
      barColor: "bg-gc-accent",
      tagColor: "text-gc-accent",
    }
  }
];

export default function MemberPage() {
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [bookings, setBookings] = useState<MemberBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [gsiRendered, setGsiRendered] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const googleNonceRef = useRef<string>("");

  // Active Dashboard Tab & 3D Transition Direction
  const [activeTab, setActiveTab] = useState<"level" | "history" | "quests" | "profile">("quests");
  const [tabDirection, setTabDirection] = useState<number>(1);

  const DASHBOARD_TABS = [
    { id: "quests", label: "Misi Warnet" },
    { id: "level", label: "Pangkat & Benefit" },
    { id: "history", label: "Riwayat Booking" },
    { id: "profile", label: "Info Akun" },
  ] as const;

  const handleTabChange = (newTab: "level" | "history" | "quests" | "profile") => {
    if (newTab === activeTab) return;
    const currentIndex = DASHBOARD_TABS.findIndex((t) => t.id === activeTab);
    const newIndex = DASHBOARD_TABS.findIndex((t) => t.id === newTab);
    setTabDirection(newIndex > currentIndex ? 1 : -1);
    setActiveTab(newTab);
  };

  // 3D Quest Carousel Active Index
  const [activeQuestIndex, setActiveQuestIndex] = useState(0);

  const handlePrevQuest = () => {
    setActiveQuestIndex((prev) => (prev > 0 ? prev - 1 : DAILY_QUESTS.length - 1));
  };

  const handleNextQuest = () => {
    setActiveQuestIndex((prev) => (prev < DAILY_QUESTS.length - 1 ? prev + 1 : 0));
  };

  // 3D Card Interactive Tilt State
  const [cardTilt, setCardTilt] = useState({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const rotateX = -(y / (rect.height / 2)) * 6;
    const rotateY = (x / (rect.width / 2)) * 6;
    const glareX = ((e.clientX - rect.left) / rect.width) * 100;
    const glareY = ((e.clientY - rect.top) / rect.height) * 100;
    setCardTilt({ rotateX, rotateY, glareX, glareY });
  };

  const handleCardMouseLeave = () => {
    setCardTilt({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });
  };

  // Copy Member ID State
  const [copiedId, setCopiedId] = useState(false);

  const handleCopyMemberId = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  // Auth Form States
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loginFormRef = useRef<HTMLDivElement>(null);
  const registerFormRef = useRef<HTMLDivElement>(null);
  const [formHeight, setFormHeight] = useState<number | undefined>(undefined);

  const switchAuthMode = (mode: "login" | "register") => {
    if (mode === authMode) return;
    setAuthMode(mode);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  useEffect(() => {
    const syncHeight = () => {
      if (authMode === "login" && loginFormRef.current) {
        setFormHeight(loginFormRef.current.scrollHeight);
      } else if (authMode === "register" && registerFormRef.current) {
        setFormHeight(registerFormRef.current.scrollHeight);
      }
    };

    syncHeight();
    const timer = setTimeout(syncHeight, 50);
    window.addEventListener("resize", syncHeight);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", syncHeight);
    };
  }, [authMode, errorMessage, successMessage]);

  // Topup Info Modal State
  const [showTopupInfoModal, setShowTopupInfoModal] = useState(false);

  // Forgot Password Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [isSendingForgot, setIsSendingForgot] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  // Password Recovery Mode State
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [newRecoveryPassword, setNewRecoveryPassword] = useState("");
  const [confirmRecoveryPassword, setConfirmRecoveryPassword] = useState("");
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySuccess, setRecoverySuccess] = useState<string | null>(null);

  // Profile Setup / Edit Modal States
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [modalUsername, setModalUsername] = useState("");
  const [modalFullName, setModalFullName] = useState("");
  const [modalPhone, setModalPhone] = useState("");
  const [modalPcPassword, setModalPcPassword] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [isFirstTimeSetup, setIsFirstTimeSetup] = useState(false);
  // Supabase mengirim event login lagi tiap tab dibuka kembali; tanpa ini isian yang sedang diketik terhapus.
  const setupAskedFor = useRef("");

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setGoogleLoading(true);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/member`,
        },
      });

      if (error) {
        setErrorMessage(error.message || "Gagal membuka otentikasi Google");
        setGoogleLoading(false);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Terjadi kesalahan koneksi ke Google");
      setGoogleLoading(false);
    }
  };

  // Initialize Google Identity Services (direct ID Token -> Supabase signInWithIdToken, bypasses supabase.co domain screen)
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || sessionUser || loading) return;
    const g = (window as GoogleGsiWindow).google?.accounts?.id;
    const container = googleBtnRef.current;
    if (!g || !container) return;

    let cancelled = false;
    (async () => {
      try {
        const { raw, hashed } = await generateGoogleNonce();
        if (cancelled) return;
        googleNonceRef.current = raw;

        g.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: hashed,
          ux_mode: "popup",
          use_fedcm_for_prompt: false,
          callback: async (response) => {
            if (!response.credential) {
              setErrorMessage("Token Google tidak diterima. Coba lagi.");
              return;
            }
            setErrorMessage(null);
            setSuccessMessage(null);
            setGoogleLoading(true);
            try {
              const { error } = await supabase.auth.signInWithIdToken({
                provider: "google",
                token: response.credential,
                nonce: googleNonceRef.current,
              });
              if (error) {
                setErrorMessage(error.message || "Gagal masuk dengan akun Google.");
              }
            } catch (err: any) {
              setErrorMessage(err?.message || "Terjadi kesalahan saat verifikasi Google.");
            } finally {
              setGoogleLoading(false);
            }
          },
        });

        container.innerHTML = "";
        const isDarkTheme = document.documentElement.classList.contains("dark");
        const btnWidth = Math.max(240, Math.min(400, container.offsetWidth || 340));
        g.renderButton(container, {
          type: "standard",
          theme: isDarkTheme ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          width: btnWidth,
          locale: "id",
        });
        if (!cancelled) setGsiRendered(true);
      } catch {
        if (!cancelled) setGsiRendered(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [gsiReady, sessionUser, loading, authMode]);

  // Load session
  useEffect(() => {
    async function initSession() {
      setLoading(true);

      if (typeof window !== "undefined") {
        const hash = window.location.hash;
        if (hash && hash.includes("type=recovery")) {
          setIsRecoveryMode(true);
        }
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setSessionUser(session.user);
        await fetchProfile(session.access_token);
      }
      setLoading(false);
    }

    initSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsRecoveryMode(true);
      }

      if (session?.user) {
        setSessionUser(session.user);
        await fetchProfile(session.access_token);
      } else {
        setSessionUser(null);
        setProfile(null);
        setBookings([]);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfile = async (accessToken?: string) => {
    try {
      const res = await memberFetch("/api/member/profile", {}, accessToken);
      const data = await res.json();
      if (res.ok && data.member) {
        setProfile(data.member);
        fetchBookings(accessToken);

        const incomplete = !data.member.phone?.trim() || !data.member.has_pc_password;
        if (incomplete && setupAskedFor.current !== data.member.id) {
          setupAskedFor.current = data.member.id;
          setModalUsername(data.member.username || "");
          setModalFullName(data.member.full_name || "");
          setModalPhone(data.member.phone || "");
          setModalPcPassword("");
          setModalError(null);
          setIsFirstTimeSetup(true);
          setShowProfileModal(true);
        }
      }
    } catch (_) {}
  };

  const fetchBookings = async (accessToken?: string) => {
    try {
      const res = await memberFetch("/api/member/bookings", {}, accessToken);
      const data = await res.json();
      if (res.ok && data.bookings) {
        setBookings(data.bookings);
      }
    } catch (_) {}
  };

  const openEditModal = () => {
    setModalUsername(profile?.username || "");
    setModalFullName(profile?.full_name || "");
    setModalPhone(profile?.phone || "");
    setModalPcPassword("");
    setModalError(null);
    setIsFirstTimeSetup(false);
    setShowProfileModal(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setModalLoading(true);

    try {
      const cleanUsername = modalUsername.trim().toLowerCase();
      const cleanFullName = modalFullName.trim() || cleanUsername;
      const cleanPhone = modalPhone.trim();

      if (!cleanUsername) {
        setModalError("Nickname gaming wajib diisi");
        setModalLoading(false);
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
        setModalError("Nickname hanya boleh huruf kecil, angka, dan garis bawah 3 sampai 20 karakter");
        setModalLoading(false);
        return;
      }

      if (!cleanPhone) {
        setModalError("Nomor WhatsApp wajib diisi agar operator warnet bisa mengonfirmasi antrean booking");
        setModalLoading(false);
        return;
      }

      if (!/^[0-9+\-\s]{8,20}$/.test(cleanPhone)) {
        setModalError("Format nomor WhatsApp tidak valid minimal 8 digit angka");
        setModalLoading(false);
        return;
      }

      if (!modalPcPassword && !profile?.has_pc_password) {
        setModalError("Password PC wajib dibuat supaya akun ini bisa login di PC warnet");
        setModalLoading(false);
        return;
      }

      if (modalPcPassword && (modalPcPassword.length < 4 || modalPcPassword.length > 32)) {
        setModalError("Password PC harus 4 sampai 32 karakter");
        setModalLoading(false);
        return;
      }

      const res = await memberFetch("/api/member/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sessionUser?.id,
          email: sessionUser?.email,
          username: cleanUsername,
          full_name: cleanFullName,
          phone: cleanPhone,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        setModalError(data.error || "Gagal menyimpan data diri");
        setModalLoading(false);
        return;
      }

      if (data.member) {
        setProfile(data.member);
        if (modalPcPassword) {
          const passRes = await memberFetch("/api/member/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bilik_password: modalPcPassword }),
          });
          if (!passRes.ok) {
            const passData = await passRes.json().catch(() => null);
            setModalError(`Data diri tersimpan, tapi password PC belum. ${passData?.error || "Coba simpan lagi."}`);
            return;
          }
          setProfile({ ...data.member, has_pc_password: true });
          setModalPcPassword("");
        }
        setShowProfileModal(false);
        setSuccessMessage(
          modalPcPassword
            ? "Data diri tersimpan. Password PC bisa dipakai di warnet sekitar 1 menit lagi."
            : "Data diri member berhasil disimpan"
        );
      }
    } catch (err: any) {
      setModalError(err?.message || "Terjadi kesalahan koneksi");
    } finally {
      setModalLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setActionLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPassword = password.trim();

      if (!cleanEmail || !cleanPassword) {
        setErrorMessage("Email dan password wajib diisi");
        setActionLoading(false);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (error) {
        setErrorMessage(error.message || "Email atau password salah");
        setActionLoading(false);
        return;
      }

      if (data?.user) {
        setSessionUser(data.user);
        await fetchProfile(data.session?.access_token);
        setSuccessMessage("Login berhasil. Selamat datang kembali.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Terjadi kesalahan jaringan");
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setActionLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPassword = password.trim();
      const cleanUsername = username.trim().toLowerCase();
      const cleanPhone = phone.trim();
      const cleanFullName = fullName.trim() || cleanUsername;

      if (!cleanEmail || !cleanPassword || !cleanUsername) {
        setErrorMessage("Lengkapi email, username, dan password");
        setActionLoading(false);
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
        setErrorMessage("Username hanya boleh huruf, angka, dan garis bawah 3 sampai 20 karakter");
        setActionLoading(false);
        return;
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: cleanPassword,
        options: {
          data: {
            username: cleanUsername,
            full_name: cleanFullName,
            phone: cleanPhone,
          }
        }
      });

      if (signUpError) {
        setErrorMessage(signUpError.message || "Gagal melakukan pendaftaran akun");
        setActionLoading(false);
        return;
      }

      if (signUpData.user) {
        const profileRes = await memberFetch("/api/member/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: signUpData.user.id,
            email: cleanEmail,
            username: cleanUsername,
            phone: cleanPhone,
            full_name: cleanFullName,
          }),
        });

        const profileData = await profileRes.json();
        if (!profileRes.ok) {
          setErrorMessage(profileData.error || "Gagal inisialisasi profil");
          setActionLoading(false);
          return;
        }

        setSessionUser(signUpData.user);
        setProfile(profileData.member);
        setSuccessMessage("Pendaftaran berhasil. Akun member aktif.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Terjadi kesalahan pendaftaran");
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    setActionLoading(true);
    await supabase.auth.signOut();
    setSessionUser(null);
    setProfile(null);
    setBookings([]);
    setActionLoading(false);
  };

  const handleSendForgotPasswordEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setForgotError("Masukkan alamat email terdaftar");
      return;
    }

    setIsSendingForgot(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/member`,
      });

      if (error) {
        setForgotError(error.message || "Gagal mengirim email reset password");
      } else {
        setForgotSuccess("Tautan pemulihan kata sandi telah dikirim ke email. Cek folder inbox atau spam.");
      }
    } catch (err: any) {
      setForgotError(err?.message || "Terjadi kesalahan koneksi");
    } finally {
      setIsSendingForgot(false);
    }
  };

  const handleUpdateRecoveryPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    setRecoverySuccess(null);

    const cleanPass = newRecoveryPassword.trim();
    if (cleanPass.length < 6) {
      setRecoveryError("Password baru minimal 6 karakter");
      return;
    }
    if (cleanPass !== confirmRecoveryPassword.trim()) {
      setRecoveryError("Konfirmasi password tidak cocok");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: cleanPass,
      });
      if (error) throw error;
      setRecoverySuccess("Password akun berhasil diubah. Lu sudah dapat menggunakannya.");
      setTimeout(() => {
        setIsRecoveryMode(false);
        setNewRecoveryPassword("");
        setConfirmRecoveryPassword("");
      }, 2000);
    } catch (err: any) {
      setRecoveryError(err?.message || "Gagal memperbarui password");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gc-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-3 border-gc-accent border-t-transparent animate-spin" />
          <span className="text-sm text-gc-muted uppercase tracking-widest font-extrabold">Memuat Akun</span>
        </div>
      </div>
    );
  }

  // Tier info calculation
  const currentBalance = profile?.balance || 0;
  const currentTier = calculateTier(currentBalance);
  
  // Progress calculations
  let progressPercent = 100;
  let remainingToNext = 0;
  if (currentTier.nextThreshold) {
    const range = currentTier.nextThreshold - currentTier.min;
    const gained = currentBalance - currentTier.min;
    progressPercent = Math.min(100, Math.max(5, Math.round((gained / range) * 100)));
    remainingToNext = Math.max(0, currentTier.nextThreshold - currentBalance);
  }

  // Virtual member code
  const memberCode = `GC-${(profile?.username || "PLAYER").toUpperCase().slice(0, 10)}`;

  // Dynamic Calculation: PC Jagoan & Paket Andalan dari riwayat booking
  const pcCounts: Record<string, number> = {};
  const paketCounts: Record<string, number> = {};
  bookings.forEach((b) => {
    if (b.pcs?.name) pcCounts[b.pcs.name] = (pcCounts[b.pcs.name] || 0) + 1;
    if (b.pakets?.name) paketCounts[b.pakets.name] = (paketCounts[b.pakets.name] || 0) + 1;
  });

  let favoritePc = "Belum Ada";
  let maxPcCount = 0;
  Object.entries(pcCounts).forEach(([name, count]) => {
    if (count > maxPcCount) {
      maxPcCount = count;
      favoritePc = name;
    }
  });

  let favoritePaket = "Belum Ada";
  let maxPaketCount = 0;
  Object.entries(paketCounts).forEach(([name, count]) => {
    if (count > maxPaketCount) {
      maxPaketCount = count;
      favoritePaket = name;
    }
  });

  const memberAvatarSrc = getMemberAvatar(profile?.username || sessionUser?.email);

  return (
    <div className="min-h-screen bg-gc-bg text-gc-ink py-8 px-4 sm:px-6 lg:px-10 relative flex flex-col">
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />
      
      {/* Container Lebar Nyaman untuk Monitor Standar maupun Ultrawide 21:9 */}
      <div className="w-full max-w-7xl mx-auto space-y-6 flex-1 flex flex-col">
        
        {/* Navigation Breadcrumb & Header */}
        <header className="flex items-center justify-between pb-5 border-b border-gc-line flex-wrap gap-4 shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0 shadow-xs">
              <Gamepad2 size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight uppercase text-gc-ink">Portal Member GC-Net</h1>
              </div>
              <p className="text-sm text-gc-muted font-medium mt-0.5">Akun member dan saldo deposit GC-Net</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2.5">
            {sessionUser && (
              <>
                <button
                  type="button"
                  onClick={() => setShowTopupInfoModal(true)}
                  className="text-xs sm:text-sm font-bold text-gc-ink bg-gc-panel hover:bg-gc-hover border border-gc-line hover:border-gc-line-focus transition flex items-center gap-2 uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-xs"
                >
                  <CreditCard size={15} className="text-gc-accent" />
                  <span>Isi Saldo</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={actionLoading}
                  className="text-xs sm:text-sm font-bold text-gc-red bg-gc-red-soft hover:opacity-90 border border-gc-red/30 transition flex items-center gap-2 uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-xs active:scale-[0.99] disabled:opacity-50"
                  title="Keluar dari akun member"
                >
                  <LogOut size={15} />
                  <span>Keluar</span>
                </button>
              </>
            )}
            <Link
              href="/"
              className="text-xs sm:text-sm font-extrabold text-gc-on-accent bg-gc-accent hover:bg-gc-accent-hover transition flex items-center gap-2 uppercase tracking-wider px-5 py-2.5 rounded-xl shadow-xs active:scale-[0.99]"
            >
              <span>Booking PC</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        </header>

        {sessionUser ? (
          /* ── LOGGED IN: 2-TIER COHESIVE DASHBOARD ── */
          <div className="space-y-6 flex-1 flex flex-col">
            {successMessage && (
              <div role="status" className="p-3.5 rounded-xl bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-xs sm:text-sm font-semibold flex items-center gap-2.5">
                <CheckCircle2 size={18} className="shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* ── TINGKAT 1: PANGGUNG KOKPIT GAMER (EQUAL HEIGHT BALANCED SPLIT) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch shrink-0">
              
              {/* PANEL KIRI: KARTU MEMBER VIP 3D (5 KOLOM) */}
              <div 
                className="lg:col-span-5 relative rounded-2xl p-[1px] group transition-all duration-300 ease-out hover:-translate-y-1 flex flex-col min-h-[490px] sm:min-h-[510px]"
                style={{ perspective: "1000px" }}
                onMouseMove={handleCardMouseMove}
                onMouseLeave={handleCardMouseLeave}
              >
                {/* Static Base Border */}
                <div className="absolute inset-0 rounded-2xl bg-gc-line pointer-events-none" />

                {/* Dynamic Motion Spotlight Border */}
                <div 
                  className="absolute inset-0 rounded-2xl pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  style={{
                    background: `radial-gradient(320px circle at ${cardTilt.glareX}% ${cardTilt.glareY}%, var(--gc-accent), transparent 70%)`,
                  }}
                />

                {/* Kartu Utama dengan Artwork Vektor GC Net Brand Palette (Light & Dark) */}
                <div className="relative w-full h-full rounded-[15px] bg-[#edf2fc] dark:bg-[#2d3756] p-6 sm:p-7 overflow-hidden flex flex-col justify-between shadow-[0_14px_34px_rgba(52,84,138,0.14)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.55)]">
                  {/* Vector Card Background: Light & Dark */}
                  <img
                    src="/gcnet/brand/member-card-light.svg"
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none dark:hidden"
                  />
                  <img
                    src="/gcnet/brand/member-card-premium.svg"
                    alt=""
                    aria-hidden="true"
                    className="hidden dark:block absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                  />
                  {/* Interactive Glare Sheen */}
                  <div
                    className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10"
                    style={{
                      background: `radial-gradient(280px circle at ${cardTilt.glareX}% ${cardTilt.glareY}%, rgba(215,230,255,0.22), transparent 65%)`,
                    }}
                  />

                  {/* 3D Tilting Inner Card Wrapper */}
                  <div 
                    className="h-full flex flex-col justify-between space-y-5 transition-transform duration-100 ease-out relative z-30"
                    style={{
                      transform: `rotateX(${cardTilt.rotateX}deg) rotateY(${cardTilt.rotateY}deg)`,
                      transformStyle: "preserve-3d",
                    }}
                  >
                  {/* Header Kartu: Chip EMV Vektor, Brand Kucing & Status Rank Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <img
                        src="/gcnet/brand/emv-chip.svg"
                        alt=""
                        width={42}
                        height={31}
                        className="w-[42px] h-[31px] shrink-0 drop-shadow-sm"
                      />
                      <div className="flex items-center gap-1.5">
                        <img
                          src="/gcnet/brand/logo-mark.svg"
                          alt=""
                          width={22}
                          height={22}
                          className="w-[22px] h-[22px] shrink-0"
                        />
                        <span className="text-[11px] font-mono tracking-[0.16em] text-[#34548a] dark:text-[#d7e6ff] uppercase font-extrabold">
                          GC MEMBER
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#c58a1a]/35 dark:border-[#f7e2a8]/40 bg-[#f7ead1]/90 dark:bg-[#f7e2a8]/15 backdrop-blur-sm text-[#8a5d08] dark:text-[#fde6a6]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#c58a1a] dark:bg-[#fde6a6]" />
                      <span className="font-mono font-bold tracking-wider text-xs uppercase">{currentTier.name}</span>
                    </div>
                  </div>

                  {/* Nickname & Identitas Akun */}
                  <div className="flex items-center gap-3.5 pt-1">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/80 dark:bg-white/15 border border-[#34548a]/15 dark:border-white/25 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                      <img
                        src={memberAvatarSrc}
                        alt={profile?.username || "Avatar Member"}
                        width={64}
                        height={64}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#222944] dark:text-white tracking-tight uppercase truncate">
                          {profile?.username || sessionUser.email?.split("@")[0]}
                        </h2>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#34548a]/10 dark:bg-[#a8dcf5]/20 border border-[#34548a]/25 dark:border-[#a8dcf5]/40 text-[#34548a] dark:text-[#d7e6ff] text-[11px] font-bold tracking-wide shrink-0">
                          <CheckCircle2 size={12} className="shrink-0 text-[#34548a] dark:text-[#a8dcf5]" />
                          <span>Verified</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1 truncate">
                        <span className="text-xs sm:text-sm text-[#a6710c] dark:text-[#fde6a6] font-bold">
                          {currentTier.title}
                        </span>
                        <span className="text-[#34548a]/40 dark:text-[#a9c4fb]/50">•</span>
                        <p className="text-xs sm:text-sm text-[#4e5775] dark:text-[#d7e6ff]/80 font-medium truncate">
                          {profile?.full_name || sessionUser.email}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Saldo Deposit (Frosted Light Glass / Translucent Dark Glass) */}
                  <div className="rounded-xl bg-white/80 dark:bg-white/[0.08] backdrop-blur-md border border-[#34548a]/15 dark:border-white/15 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] uppercase text-[#565c78] dark:text-[#d7e6ff]/75 font-bold tracking-wider">
                        Saldo Deposit
                      </span>

                      <button
                        type="button"
                        onClick={() => handleCopyMemberId(memberCode)}
                        title="Salin ID Member"
                        className="px-2.5 py-1 rounded-lg bg-[#e8eefb] hover:bg-[#dce6f8] dark:bg-white/10 dark:hover:bg-white/20 border border-[#34548a]/20 dark:border-white/15 text-[#222944] dark:text-white transition flex items-center gap-1.5 shrink-0 active:scale-95"
                      >
                        <span className="font-mono font-bold text-xs">{memberCode}</span>
                        {copiedId ? (
                          <Check size={12} className="text-[#34548a] dark:text-[#a8dcf5]" />
                        ) : (
                          <Copy size={12} className="text-[#565c78] dark:text-[#d7e6ff]/80" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-extrabold text-[#a6710c] dark:text-[#fde6a6] font-mono tracking-wider">
                        IDR
                      </span>
                      <span className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight text-[#222944] dark:text-white">
                        {currentBalance.toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>

                  {/* HUD Progres Rank Member */}
                  <div className="rounded-xl bg-white/75 dark:bg-white/[0.07] border border-[#34548a]/12 dark:border-white/12 p-4 space-y-2.5 relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs relative z-10">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#222944] dark:text-white uppercase tracking-wider">
                          Rank {currentTier.name}
                        </span>
                        {currentTier.nextTier && (
                          <span className="text-xs text-[#565c78] dark:text-[#d7e6ff]/75 font-medium">
                            menuju {currentTier.nextTier}
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums font-extrabold text-[#34548a] dark:text-[#a8dcf5] text-sm">
                        {progressPercent}%
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-[#34548a]/12 dark:bg-white/15 overflow-hidden relative z-10">
                      <div 
                        className="h-full rounded-full bg-gradient-to-r from-[#34548a] to-[#7aa2f7] dark:from-[#a8dcf5] dark:to-[#f0cde0] transition-all duration-700"
                        style={{ width: `${Math.max(4, progressPercent)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#565c78] dark:text-[#d7e6ff]/75 font-mono tabular-nums relative z-10">
                      <span>IDR {currentBalance.toLocaleString("id-ID")}</span>
                      {currentTier.nextTier ? (
                        <span className="text-[#222944] dark:text-white font-semibold">
                          Isi IDR {remainingToNext.toLocaleString("id-ID")} lagi
                        </span>
                      ) : (
                        <span className="text-[#a6710c] dark:text-[#fde6a6] font-bold">Pangkat Tertinggi</span>
                      )}
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* PANEL KANAN: PANEL COMMAND HUD GAMER (7 KOLOM) */}
            <div className="lg:col-span-7 rounded-2xl bg-gc-panel border border-gc-line p-6 sm:p-7 shadow-sm flex flex-col justify-between relative overflow-hidden min-h-[490px] sm:min-h-[510px]">
              {/* Header HUD */}
              <div className="flex items-center justify-between pb-3.5 border-b border-gc-line relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shadow-xs">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold uppercase text-gc-ink tracking-wider">
                      Status & Aktivitas Member
                    </h3>
                    <p className="text-xs text-gc-muted font-medium">
                      Ringkasan preferensi bermain di GC-Net
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-gc-prepay-fill border border-gc-prepay/30">
                  <span className="w-2 h-2 rounded-full bg-gc-prepay animate-pulse" />
                  <span className="text-xs font-mono font-bold text-gc-prepay uppercase">
                    10 Unit Aktif
                  </span>
                </div>
              </div>

              {/* Grid 4 Kartu Interaktif */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-4 relative z-10 flex-1 content-center">
                {/* 1. PC Jagoan */}
                <motion.div 
                  whileHover={{ scale: 1.01, y: -2 }}
                  transition={{ duration: 0.15 }}
                  className="p-4 rounded-xl bg-gc-soft border border-gc-line hover:border-gc-line-focus transition-all duration-200 space-y-2 cursor-default"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gc-prepay-fill border border-gc-prepay/30 flex items-center justify-center text-gc-prepay">
                        <Monitor size={16} />
                      </div>
                      <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">
                        PC Jagoan
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-gc-prepay bg-gc-prepay-fill px-2 py-0.5 rounded-md border border-gc-prepay/25">
                      Favorit
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-gc-ink font-mono tracking-tight pt-0.5">
                    {favoritePc}
                  </div>
                  <p className="text-xs text-gc-muted font-medium">
                    Meja gaming yang paling sering lu pesan
                  </p>
                </motion.div>

                {/* 2. Paket Andalan */}
                <motion.div 
                  whileHover={{ scale: 1.01, y: -2 }}
                  transition={{ duration: 0.15 }}
                  className="p-4 rounded-xl bg-gc-soft border border-gc-line hover:border-gc-line-focus transition-all duration-200 space-y-2 cursor-default"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gc-postpay-fill border border-gc-postpay/30 flex items-center justify-center text-gc-postpay">
                        <Clock size={16} />
                      </div>
                      <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">
                        Paket Andalan
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-gc-postpay bg-gc-postpay-fill px-2 py-0.5 rounded-md border border-gc-postpay/25">
                      Billing
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-gc-ink truncate tracking-tight pt-0.5">
                    {favoritePaket}
                  </div>
                  <p className="text-xs text-gc-muted font-medium leading-relaxed">
                    Pilihan paket main yang paling rutin lu ambil
                  </p>
                </motion.div>

                {/* 3. Privilese Pangkat */}
                <motion.div 
                  whileHover={{ scale: 1.01, y: -2 }}
                  transition={{ duration: 0.15 }}
                  className="p-4 rounded-xl bg-gc-soft border border-gc-line hover:border-gc-line-focus transition-all duration-200 space-y-2 cursor-default"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent">
                        <ShieldCheck size={16} />
                      </div>
                      <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">
                        Privilese {currentTier.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-gc-accent bg-gc-panel px-2 py-0.5 rounded-md border border-gc-line">
                      {currentTier.title}
                    </span>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-gc-ink tracking-tight pt-0.5 break-words">
                    {currentTier.perks?.[0] || "Akses standard billing"}
                  </div>
                  <p className="text-xs text-gc-muted font-medium leading-relaxed">
                    Hak istimewa aktif member pangkat {currentTier.name}
                  </p>
                </motion.div>

                {/* 4. Akses Chat Operator Kasir */}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01, y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => window.dispatchEvent(new Event("gc-open-member-chat"))}
                  className="p-4 rounded-xl bg-gc-soft hover:bg-gc-hover border border-gc-accent/40 hover:border-gc-accent text-left transition-all duration-200 space-y-2 flex flex-col justify-between group/chat cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent">
                        <Headphones size={16} className="group-hover/chat:rotate-12 transition-transform duration-300" />
                      </div>
                      <span className="text-xs font-bold text-gc-muted uppercase tracking-wider">
                        Chat Operator Kasir
                      </span>
                    </div>
                    <span className="flex h-2 w-2 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gc-prepay opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-gc-prepay" />
                    </span>
                  </div>
                  <div className="flex items-center justify-between w-full pt-0.5">
                    <span className="text-sm sm:text-base font-extrabold text-gc-ink uppercase tracking-wide group-hover/chat:text-gc-accent transition-colors">
                      Buka Pesan Kasir
                    </span>
                    <ArrowRight size={16} className="text-gc-muted group-hover/chat:text-gc-accent group-hover/chat:translate-x-1 transition-all" />
                  </div>
                  <p className="text-xs text-gc-muted font-medium">
                    Bantuan cepat seputar PC dan pesanan
                  </p>
                </motion.button>
              </div>

              {/* Footer Mini HUD */}
              <div className="flex items-center justify-between pt-3 border-t border-gc-line text-xs text-gc-muted font-mono relative z-10">
                <span>Member ID: {memberCode}</span>
                <span className="text-gc-ink font-semibold tabular-nums">Total Booking: {bookings.length} Pesanan</span>
              </div>
            </div>

          </div>

          {/* ── TINGKAT 2: PANGGUNG TAB HUB AKTIVITAS LEBAR PENUH (FUL KE BAWAH & 3D GESER) ── */}
          <div className="rounded-2xl bg-gc-panel border border-gc-line p-5 sm:p-6 shadow-sm flex-1 flex flex-col justify-between min-h-[460px] sm:min-h-[520px]">
            
            {/* Header Tab Terintegrasi dengan Animasi Sliding Pill */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-gc-soft border border-gc-line overflow-x-auto relative shrink-0">
              {DASHBOARD_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`relative flex-1 py-2.5 px-3 text-xs sm:text-sm font-extrabold uppercase tracking-wider rounded-lg transition-colors whitespace-nowrap z-10 cursor-pointer ${
                      isActive ? "text-gc-on-accent" : "text-gc-muted hover:text-gc-ink"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeTabPill"
                        className="absolute inset-0 bg-gc-accent rounded-lg shadow-xs z-[-1]"
                        transition={{ type: "spring", stiffness: 450, damping: 35 }}
                      />
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Konten Tab dengan Animasi Geser 3D Berperspektif */}
            <div className="flex-1 flex flex-col relative overflow-hidden mt-4" style={{ perspective: "1200px" }}>
              <AnimatePresence mode="wait" custom={tabDirection}>
                <motion.div
                  key={activeTab}
                  custom={tabDirection}
                  variants={{
                    enter: (dir: number) => ({
                      x: dir > 0 ? "40%" : "-40%",
                      rotateY: dir > 0 ? 25 : -25,
                      opacity: 0,
                      scale: 0.94,
                      filter: "blur(2px)",
                    }),
                    center: {
                      x: 0,
                      rotateY: 0,
                      opacity: 1,
                      scale: 1,
                      filter: "blur(0px)",
                      transition: {
                        type: "spring",
                        stiffness: 300,
                        damping: 28,
                        mass: 0.7,
                      },
                    },
                    exit: (dir: number) => ({
                      x: dir > 0 ? "-40%" : "40%",
                      rotateY: dir > 0 ? -25 : 25,
                      opacity: 0,
                      scale: 0.94,
                      filter: "blur(2px)",
                      transition: {
                        duration: 0.2,
                        ease: "easeInOut",
                      },
                    }),
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  style={{ transformStyle: "preserve-3d" }}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.2}
                  onDragEnd={(_, info) => {
                    const threshold = 50;
                    const currentIndex = DASHBOARD_TABS.findIndex((t) => t.id === activeTab);
                    if (info.offset.x < -threshold && currentIndex < DASHBOARD_TABS.length - 1) {
                      handleTabChange(DASHBOARD_TABS[currentIndex + 1].id);
                    } else if (info.offset.x > threshold && currentIndex > 0) {
                      handleTabChange(DASHBOARD_TABS[currentIndex - 1].id);
                    }
                  }}
                  className="flex-1 flex flex-col justify-between w-full select-none"
                >
                
                {/* TAB 1: PANGKAT & BENEFIT */}
                {activeTab === "level" && (
                  <div className="flex-1 flex flex-col justify-between space-y-4">
                    {/* Header Pangkat Tanpa Kata Tier */}
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                          <Trophy size={18} />
                        </div>
                        <div>
                          <h3 className="text-base sm:text-lg font-extrabold uppercase text-gc-ink tracking-wide">
                            Pangkat Akun
                          </h3>
                          <p className="text-xs text-gc-muted font-medium">
                            Kumpulkan saldo deposit untuk naik pangkat dan buka prioritas PC
                          </p>
                        </div>
                      </div>

                      <span className={`text-xs font-extrabold uppercase px-3 py-1 rounded-full border ${currentTier.badgeBg} ${currentTier.badgeText} ${currentTier.badgeBorder} tracking-wider`}>
                        {currentTier.name}
                      </span>
                    </div>

                    {/* Tangga Pangkat Gamer */}
                    <div className="space-y-2 flex-1 flex flex-col justify-center">
                      <span className="text-xs uppercase font-bold text-gc-muted tracking-wider block">
                        Daftar Tingkatan Pangkat
                      </span>
                      <div className="space-y-2">
                        {ALL_RANKS.map((rank, idx) => {
                          const isCurrent = currentTier.name === rank.name;
                          const isUnlocked = currentBalance >= rank.threshold;
                          return (
                            <div 
                              key={idx}
                              className={`p-3 px-4 rounded-xl border transition flex items-center justify-between gap-3 ${
                                isCurrent
                                  ? "bg-gc-soft border-gc-accent shadow-xs"
                                  : isUnlocked
                                  ? "bg-gc-panel border-gc-line hover:border-gc-line-focus"
                                  : "bg-gc-bg/60 border-gc-line opacity-65"
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded border ${rank.badgeBg} ${rank.badgeText} ${rank.badgeBorder} tracking-wider shrink-0`}>
                                  {rank.name}
                                </span>
                                <span className="text-xs sm:text-sm font-bold text-gc-ink truncate">
                                  {rank.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span className="text-xs sm:text-sm font-mono tabular-nums text-gc-muted">
                                  {rank.threshold === 0 ? "Akun Baru" : `IDR ${rank.threshold.toLocaleString("id-ID")}`}
                                </span>
                                {isCurrent ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gc-prepay-fill text-gc-prepay text-[10px] font-bold border border-gc-prepay/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-gc-prepay animate-pulse" />
                                    <span>Aktif</span>
                                  </span>
                                ) : isUnlocked ? (
                                  <span className="text-gc-prepay text-xs flex items-center gap-1 font-bold">
                                    <Check size={13} />
                                    <span className="text-[10px] hidden sm:inline">Terbuka</span>
                                  </span>
                                ) : (
                                  <span className="text-gc-muted text-xs font-bold uppercase">
                                    Terkunci
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Ringkasan Booking Member */}
                    <div className="flex items-center justify-between p-3.5 px-4 rounded-xl bg-gc-soft border border-gc-line">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-gc-postpay-fill border border-gc-postpay/30 flex items-center justify-center text-gc-postpay shrink-0">
                          <Flame size={15} />
                        </div>
                        <span className="text-xs font-bold uppercase text-gc-ink tracking-wider">
                          Total Booking Selesai
                        </span>
                      </div>
                      <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                        <span className="text-base sm:text-lg font-extrabold text-gc-ink">{bookings.length}</span>
                        <span className="text-xs text-gc-muted font-medium">Pesanan</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: MISI WARNET */}
                {activeTab === "quests" && (
                  <div className="flex-1 flex flex-col justify-between space-y-4">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                          <Gift size={18} />
                        </div>
                        <div>
                          <h3 className="text-base sm:text-lg font-extrabold uppercase text-gc-ink tracking-wide">
                            Misi Harian
                          </h3>
                          <p className="text-xs text-gc-muted font-medium">
                            Selesaikan misi harian untuk mengumpulkan EXP akun
                          </p>
                        </div>
                      </div>

                      <span className="hidden sm:inline-flex text-[11px] font-mono font-bold text-gc-muted px-2.5 py-1 rounded-lg bg-gc-soft border border-gc-line">
                        RESET 24 JAM
                      </span>
                    </div>

                    {/* 3D Quest Coverflow Carousel Stage */}
                    <div className="relative w-full flex-1 min-h-[290px] sm:min-h-[330px] flex items-center justify-center overflow-hidden rounded-2xl bg-gc-bg/60 border border-gc-line" style={{ perspective: "1000px" }}>
                      {/* Dynamic Atmospheric Glow */}
                      <div 
                        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[280px] h-[280px] ${DAILY_QUESTS[activeQuestIndex].theme.glow} blur-[80px] rounded-full pointer-events-none transition-colors duration-700`} 
                      />

                      {/* Nav Button Left */}
                      <button
                        type="button"
                        onClick={handlePrevQuest}
                        aria-label="Misi Sebelumnya"
                        className="absolute left-3 z-40 w-10 h-10 rounded-xl bg-gc-panel hover:bg-gc-hover border border-gc-line text-gc-ink flex items-center justify-center transition shadow-sm active:scale-95"
                      >
                        <ChevronLeft size={20} />
                      </button>

                      {/* Nav Button Right */}
                      <button
                        type="button"
                        onClick={handleNextQuest}
                        aria-label="Misi Selanjutnya"
                        className="absolute right-3 z-40 w-10 h-10 rounded-xl bg-gc-panel hover:bg-gc-hover border border-gc-line text-gc-ink flex items-center justify-center transition shadow-sm active:scale-95"
                      >
                        <ChevronRight size={20} />
                      </button>

                      {/* 3D Track */}
                      <div className="relative w-full h-full flex items-center justify-center" style={{ transformStyle: "preserve-3d" }}>
                        <AnimatePresence initial={false}>
                          {DAILY_QUESTS.map((quest, index) => {
                            const offset = index - activeQuestIndex;
                            const isActive = offset === 0;
                            const IconComponent = quest.icon;

                            // 3D placement logic
                            const x = offset * 230;
                            const rotateY = offset * -28;
                            const scale = isActive ? 1.05 : 0.86;
                            const zIndex = isActive ? 30 : 10;
                            const opacity = isActive ? 1 : 0.5;

                            return (
                              <motion.div
                                key={quest.id}
                                onClick={() => setActiveQuestIndex(index)}
                                className={`absolute w-[280px] sm:w-[320px] p-5 sm:p-6 rounded-2xl ${quest.theme.bgCard} border ${isActive ? quest.theme.borderActive : quest.theme.border} cursor-pointer transition-colors duration-300 shadow-lg flex flex-col justify-between select-none`}
                                style={{
                                  zIndex,
                                  transformOrigin: "center center",
                                }}
                                animate={{
                                  x,
                                  rotateY,
                                  scale,
                                  opacity,
                                  rotateZ: isActive ? 0 : offset * -2,
                                }}
                                transition={{
                                  type: "spring",
                                  stiffness: 260,
                                  damping: 24,
                                }}
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-3">
                                    <div className={`w-10 h-10 rounded-xl ${quest.theme.iconBg} border border-gc-line flex items-center justify-center ${quest.theme.iconText} shrink-0`}>
                                      <IconComponent size={20} />
                                    </div>
                                    <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${quest.theme.badgeBg} ${quest.theme.badgeText} border ${quest.theme.badgeBorder} tracking-wider`}>
                                      {quest.tag}
                                    </span>
                                  </div>

                                  <h4 className="text-base sm:text-lg font-extrabold text-gc-ink mb-1.5">
                                    {quest.title}
                                  </h4>
                                  <p className="text-xs text-gc-muted font-medium leading-relaxed">
                                    {quest.desc}
                                  </p>
                                </div>

                                <div className="mt-4 pt-3.5 border-t border-gc-line space-y-2.5">
                                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                                    <span className="text-gc-muted font-medium">Progres</span>
                                    <span className={`${quest.theme.accent} font-bold`}>
                                      {quest.progressCurrent} / {quest.progressMax}
                                    </span>
                                  </div>
                                  <div className="w-full h-2 rounded-full bg-gc-soft border border-gc-line overflow-hidden p-0.5">
                                    <div
                                      className={`h-full rounded-full ${quest.theme.barColor} transition-all duration-500`}
                                      style={{ width: `${(quest.progressCurrent / quest.progressMax) * 100}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between pt-1">
                                    <span className="text-[11px] text-gc-muted font-bold uppercase tracking-wider">Hadiah</span>
                                    <span className={`text-xs font-mono font-extrabold ${quest.theme.tagColor} ${quest.theme.badgeBg} px-2.5 py-0.5 rounded-md border ${quest.theme.badgeBorder}`}>
                                      +{quest.rewardExp} EXP
                                    </span>
                                  </div>
                                </div>
                              </motion.div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: RIWAYAT BOOKING */}
                {activeTab === "history" && (
                  <div className="flex-1 flex flex-col justify-between space-y-4">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                          <Clock size={18} />
                        </div>
                        <div>
                          <h3 className="text-base sm:text-lg font-extrabold uppercase text-gc-ink tracking-wide">
                            Riwayat Pemesanan PC
                          </h3>
                          <p className="text-xs text-gc-muted font-medium">
                            Daftar tiket dan status antrean bermain lu di GC-Net
                          </p>
                        </div>
                      </div>

                      <Link
                        href="/"
                        className="text-xs font-bold text-gc-accent hover:underline flex items-center gap-1.5"
                      >
                        <span>Pesan PC Baru</span>
                        <ArrowRight size={14} />
                      </Link>
                    </div>

                    {bookings.length === 0 ? (
                      <div className="py-12 px-4 text-center border border-dashed border-gc-line bg-gc-bg/50 rounded-2xl flex-1 flex flex-col items-center justify-center">
                        <img
                          src="/gcnet/images/empty/empty-select-pc.png"
                          alt="Belum ada riwayat booking"
                          width={112}
                          height={112}
                          className="w-28 h-28 object-contain mb-3"
                        />
                        <p className="text-sm font-extrabold text-gc-ink uppercase">Belum ada riwayat booking</p>
                        <p className="text-xs text-gc-muted mt-1 mb-4 max-w-sm">
                          Pesan PC favorit lu sekarang dan nikmati kecepatan gaming premium
                        </p>
                        <Link
                          href="/"
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold text-xs uppercase tracking-wider transition"
                        >
                          <span>Pilih PC Sekarang</span>
                          <ArrowRight size={14} />
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-3 flex-1 max-h-[380px] overflow-y-auto pr-1 custom-card-scrollbar">
                        {bookings.map((b) => (
                          <div
                            key={b.id}
                            className="p-4 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-between flex-wrap gap-3 hover:border-gc-line-focus transition"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent font-mono font-bold text-xs shrink-0">
                                {b.pc_id}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-extrabold text-gc-ink">
                                    {b.pcs?.name || b.pc_id}
                                  </span>
                                  <span className="text-xs font-mono text-gc-muted font-bold">
                                    {b.id}
                                  </span>
                                </div>
                                <span className="text-xs text-gc-muted font-medium block mt-0.5">
                                  {b.pakets?.name || b.paket_id} • {b.pakets?.duration_hours ? `${b.pakets.duration_hours} Jam` : "Paket Standar"}
                                </span>
                              </div>
                            </div>

                            <div className="text-right">
                              <span className={`text-xs font-extrabold uppercase px-3 py-1 rounded-full border block ${
                                b.status === "active"
                                  ? "bg-gc-prepay-fill text-gc-prepay border-gc-prepay/30"
                                  : b.status === "pending"
                                  ? "bg-gc-postpay-fill text-gc-postpay border-gc-postpay/30"
                                  : b.status === "completed"
                                  ? "bg-gc-panel text-gc-muted border-gc-line"
                                  : "bg-gc-red-soft text-gc-red border-gc-red/30"
                              }`}>
                                {b.status === "active"
                                  ? "Sesi Berjalan"
                                  : b.status === "pending"
                                  ? "Menunggu OP"
                                  : b.status === "completed"
                                  ? "Selesai"
                                  : "Dibatalkan"}
                              </span>
                              <span className="text-xs text-gc-muted font-mono tabular-nums mt-1 block">
                                {new Date(b.created_at).toLocaleDateString("id-ID", {
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit"
                                })}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: INFO AKUN & KEAMANAN */}
                {activeTab === "profile" && (
                  <div className="flex-1 flex flex-col justify-between space-y-4">
                    <div className="flex items-center gap-3 mb-1">
                      <div className="w-9 h-9 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                        <ShieldCheck size={18} />
                      </div>
                      <div>
                        <h3 className="text-base sm:text-lg font-extrabold uppercase text-gc-ink tracking-wide">
                          Informasi Akun Terdaftar
                        </h3>
                        <p className="text-xs text-gc-muted font-medium">
                          Data identitas dan keamanan akun pemain
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1 flex-1 content-center">
                      <div className="p-4 rounded-xl bg-gc-soft border border-gc-line">
                        <span className="text-xs text-gc-muted uppercase font-bold block mb-1">Email Terhubung</span>
                        <span className="text-sm text-gc-ink font-bold break-all">{sessionUser.email}</span>
                      </div>

                      <div className="p-4 rounded-xl bg-gc-soft border border-gc-line">
                        <span className="text-xs text-gc-muted uppercase font-bold block mb-1">Nomor WhatsApp</span>
                        <span className="text-sm text-gc-ink font-bold">{profile?.phone || "Belum diatur"}</span>
                      </div>

                      <div className="p-4 rounded-xl bg-gc-soft border border-gc-line">
                        <span className="text-xs text-gc-muted uppercase font-bold block mb-1">Kode Kartu Billing</span>
                        <span className="text-gc-accent font-mono text-sm font-bold">{memberCode}</span>
                      </div>

                      <div className="p-4 rounded-xl bg-gc-soft border border-gc-line">
                        <span className="text-xs text-gc-muted uppercase font-bold block mb-1">Waktu Pendaftaran</span>
                        <span className="text-sm text-gc-ink font-bold">
                          {profile?.created_at
                            ? new Date(profile.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })
                            : "-"}
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gc-line flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={openEditModal}
                          className="px-4 py-2 rounded-xl bg-gc-soft hover:bg-gc-hover border border-gc-line text-gc-ink font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition"
                        >
                          <Pencil size={14} className="text-gc-accent shrink-0" />
                          <span>Ubah Profil</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(sessionUser.email || "");
                            setForgotError(null);
                            setForgotSuccess(null);
                            setShowForgotModal(true);
                          }}
                          className="text-xs sm:text-sm text-gc-muted hover:text-gc-accent font-bold flex items-center gap-2 transition"
                        >
                          <Key size={15} />
                          <span>Ganti Password</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleLogout}
                        disabled={actionLoading}
                        className="px-4 py-2 rounded-xl bg-gc-red-soft hover:opacity-90 text-gc-red border border-gc-red/30 font-bold text-xs uppercase tracking-wider flex items-center gap-2 transition"
                      >
                        <LogOut size={14} />
                        <span>Keluar Akun</span>
                      </button>
                    </div>
                  </div>
                )}

                </motion.div>
              </AnimatePresence>
            </div>

          </div>

        </div>
        ) : (
          /* ── NOT LOGGED IN: SHOWCASE & AUTH TERMINAL ── */
          <div className="flex-1 flex flex-col justify-center py-4 lg:py-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              
              {/* PANEL KIRI: SHOWCASE SISTEM PANGKAT & IDENTITAS MEMBER */}
              <div className="lg:col-span-7 space-y-6 sm:space-y-7">
                {/* Header Ringkas & Padat */}
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gc-panel border border-gc-line text-gc-accent text-xs font-extrabold uppercase tracking-wider">
                    <ShieldCheck size={14} className="shrink-0" />
                    <span>Member GC-Net</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase tracking-tight text-gc-ink leading-tight">
                    Portal Billing Member
                  </h2>
                  <p className="text-xs sm:text-sm text-gc-muted font-medium max-w-lg leading-relaxed">
                    Akses akun personal, akumulasi EXP sesi, dan kelola saldo workstation GC-Net.
                  </p>
                </div>

                {/* Kartu Member VIP Preview dengan Artwork Vektor GC Net Brand Palette (Light & Dark) */}
                <div className="relative rounded-2xl border border-[#34548a]/20 dark:border-[#8ca8e0]/35 bg-[#edf2fc] dark:bg-[#2d3756] max-w-lg shadow-[0_14px_34px_rgba(52,84,138,0.14)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.55)] overflow-hidden">
                  <img
                    src="/gcnet/brand/member-card-light.svg"
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none dark:hidden"
                  />
                  <img
                    src="/gcnet/brand/member-card-premium.svg"
                    alt=""
                    aria-hidden="true"
                    className="hidden dark:block absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                  />
                  <div className="relative z-10 p-5 sm:p-6 space-y-5">
                    {/* Header Kartu: Chip EMV Vektor & Badge Pangkat Gold Striker */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <img
                          src="/gcnet/brand/emv-chip.svg"
                          alt=""
                          width={42}
                          height={31}
                          className="w-[42px] h-[31px] shrink-0 drop-shadow-sm"
                        />
                        <div className="flex items-center gap-1.5">
                          <img
                            src="/gcnet/brand/logo-mark.svg"
                            alt=""
                            width={22}
                            height={22}
                            className="w-[22px] h-[22px] shrink-0"
                          />
                          <span className="text-[11px] font-mono tracking-[0.16em] text-[#34548a] dark:text-[#d7e6ff] uppercase font-extrabold">
                            GC MEMBER
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#c58a1a]/35 dark:border-[#f7e2a8]/40 bg-[#f7ead1]/90 dark:bg-[#f7e2a8]/15 backdrop-blur-sm text-[#8a5d08] dark:text-[#fde6a6]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#c58a1a] dark:bg-[#fde6a6]" />
                        <span className="font-mono font-bold tracking-wider text-xs uppercase">GOLD</span>
                      </div>
                    </div>

                    {/* Identitas Player Preview */}
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/80 dark:bg-white/15 border border-[#34548a]/15 dark:border-white/25 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                        <img
                          src="/gcnet/images/avatars/avatar-cat-2.png"
                          alt="Avatar Member Preview"
                          width={56}
                          height={56}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-xl sm:text-2xl font-extrabold text-[#222944] dark:text-white tracking-tight uppercase truncate">
                            PRO_GAMER_GC
                          </h3>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#34548a]/10 dark:bg-[#a8dcf5]/20 border border-[#34548a]/25 dark:border-[#a8dcf5]/40 text-[#34548a] dark:text-[#d7e6ff] text-[11px] font-bold shrink-0">
                            <CheckCircle2 size={12} className="text-[#34548a] dark:text-[#a8dcf5]" />
                            <span>Verified</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs">
                          <span className="text-[#a6710c] dark:text-[#fde6a6] font-bold">Striker</span>
                          <span className="text-[#34548a]/40 dark:text-[#a9c4fb]/50">•</span>
                          <span className="text-[#4e5775] dark:text-[#d7e6ff]/80">Member Aktif Workstation GC Net</span>
                        </div>
                      </div>
                    </div>

                    {/* Saldo & Info Sesi (Frosted Light Glass / Translucent Dark Glass) */}
                    <div className="rounded-xl bg-white/80 dark:bg-white/[0.08] backdrop-blur-md border border-[#34548a]/15 dark:border-white/15 p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#565c78] dark:text-[#d7e6ff]/75 font-bold uppercase tracking-wider text-[11px]">Simulasi Saldo</span>
                        <span className="font-mono font-bold text-[#34548a] dark:text-[#d7e6ff] text-[11px]">ID: GC-7749-VIP</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-2xl sm:text-3xl font-extrabold text-[#222944] dark:text-white font-mono tabular-nums">Rp 250.000</span>
                        <span className="text-[11px] text-[#a6710c] dark:text-[#fde6a6] font-bold">Rank Striker Aktif</span>
                      </div>

                      <div className="pt-2.5 border-t border-[#34548a]/15 dark:border-white/15 grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-[#565c78] dark:text-[#d7e6ff]/70 uppercase font-bold block">Biaya Login Sesi</span>
                          <span className="text-[#222944] dark:text-white font-mono font-bold">Rp 2.000 per Sesi</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-[#565c78] dark:text-[#d7e6ff]/70 uppercase font-bold block">Masa Aktif Akun</span>
                          <span className="text-[#4e7a3f] dark:text-[#a8dcf5] font-mono font-bold">30 Hari Perpanjangan</span>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between text-[10px] text-[#565c78] dark:text-[#d7e6ff]/75 font-bold uppercase">
                          <span>Sistem EXP Pangkat Billing</span>
                          <span className="text-[#34548a] dark:text-[#a8dcf5] font-mono">Integrasi GC Hub</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#34548a]/12 dark:bg-white/15 rounded-full overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-[#34548a] to-[#7aa2f7] dark:from-[#a8dcf5] dark:to-[#f0cde0] rounded-full w-[65%]" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Strip 5 Pangkat Member (Roadmap Tier Gamer) */}
                <div className="space-y-2.5 max-w-lg">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gc-muted uppercase tracking-wider text-[11px]">
                      Tingkatan Pangkat Gamer
                    </span>
                    <span className="text-xs text-gc-ink font-medium">Akumulasi EXP Sesi Main</span>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                    {ALL_RANKS.map((rank, idx) => {
                      const tierLabels = ["Tier I", "Tier II", "Tier III", "Tier IV", "Tier V"];
                      return (
                        <div
                          key={idx}
                          className={`p-2 sm:p-2.5 rounded-xl border text-center transition ${
                            rank.name === "GOLD"
                              ? "bg-gc-postpay-fill border-gc-marka/60 shadow-xs"
                              : "bg-gc-panel border-gc-line"
                          }`}
                        >
                          <div className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider ${rank.badgeText}`}>
                            {rank.name}
                          </div>
                          <div className="text-[10px] sm:text-xs font-bold text-gc-ink mt-0.5 break-words leading-tight">
                            {rank.title}
                          </div>
                          <div className="text-[10px] font-mono text-gc-muted mt-1">
                            {tierLabels[idx]}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* PANEL KANAN: AUTH TERMINAL */}
              <div className="lg:col-span-5 w-full max-w-md mx-auto lg:max-w-none">
                <div className="relative">
                  <motion.div 
                    layout 
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    className="relative rounded-2xl bg-gc-panel border border-gc-line p-6 sm:p-8 shadow-sm space-y-6 overflow-hidden"
                  >
                    {/* Header Terminal Card */}
                    <div className="flex items-center gap-3 pb-4 border-b border-gc-line">
                      <div className="w-10 h-10 rounded-xl bg-gc-soft border border-gc-line text-gc-accent flex items-center justify-center shrink-0 relative overflow-hidden">
                        <motion.div
                          animate={{ y: authMode === "login" ? 0 : -32, opacity: authMode === "login" ? 1 : 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="absolute flex items-center justify-center"
                        >
                          <LogIn size={20} />
                        </motion.div>
                        <motion.div
                          animate={{ y: authMode === "register" ? 0 : 32, opacity: authMode === "register" ? 1 : 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="absolute flex items-center justify-center"
                        >
                          <UserPlus size={20} />
                        </motion.div>
                      </div>
                      <div className="relative h-11 flex-1 overflow-hidden">
                        <motion.div
                          animate={{ y: authMode === "login" ? 0 : -44, opacity: authMode === "login" ? 1 : 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="absolute inset-0 flex flex-col justify-center"
                        >
                          <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-gc-ink">
                            Masuk Portal Member
                          </h3>
                          <p className="text-xs text-gc-muted font-medium">
                            Gunakan email atau username terdaftar lu
                          </p>
                        </motion.div>
                        <motion.div
                          animate={{ y: authMode === "register" ? 0 : 44, opacity: authMode === "register" ? 1 : 0 }}
                          transition={{ duration: 0.22, ease: "easeInOut" }}
                          className="absolute inset-0 flex flex-col justify-center"
                        >
                          <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-gc-ink">
                            Registrasi Member
                          </h3>
                          <p className="text-xs text-gc-muted font-medium">
                            Aktivasi akun untuk billing workstation warnet
                          </p>
                        </motion.div>
                      </div>
                    </div>

                    {/* Tab Selector with Smooth Sliding Pill */}
                    <div className="relative grid grid-cols-2 p-1.5 rounded-xl bg-gc-soft border border-gc-line">
                      <button
                        type="button"
                        onClick={() => switchAuthMode("login")}
                        className={`relative z-10 py-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 ${
                          authMode === "login"
                            ? "text-gc-on-accent font-extrabold"
                            : "text-gc-muted hover:text-gc-ink"
                        }`}
                      >
                        {authMode === "login" && (
                          <motion.div
                            layoutId="activeAuthTab"
                            className="absolute inset-0 bg-gc-accent rounded-lg shadow-xs -z-10"
                            transition={{ type: "spring", stiffness: 350, damping: 30 }}
                          />
                        )}
                        <LogIn size={15} />
                        <span>Masuk Akun</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchAuthMode("register")}
                        className={`relative z-10 py-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 ${
                          authMode === "register"
                            ? "text-gc-on-accent font-extrabold"
                            : "text-gc-muted hover:text-gc-ink"
                        }`}
                      >
                        {authMode === "register" && (
                          <motion.div
                            layoutId="activeAuthTab"
                            className="absolute inset-0 bg-gc-accent rounded-lg shadow-xs -z-10"
                            transition={{ type: "spring", stiffness: 350, damping: 30 }}
                          />
                        )}
                        <UserPlus size={15} />
                        <span>Daftar Baru</span>
                      </button>
                    </div>

                    {/* Feedback Alerts */}
                    {errorMessage && (
                      <div className="p-3.5 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs sm:text-sm font-semibold flex items-center gap-2.5">
                        <AlertCircle size={18} className="shrink-0" />
                        <span>{errorMessage}</span>
                      </div>
                    )}
                    {successMessage && (
                      <div className="p-3.5 rounded-xl bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-xs sm:text-sm font-semibold flex items-center gap-2.5">
                        <CheckCircle2 size={18} className="shrink-0" />
                        <span>{successMessage}</span>
                      </div>
                    )}

                    {/* 2-Pane Carousel Slider: Pure Simultaneous Horizontal Slide */}
                    <motion.div 
                      animate={{ height: formHeight }}
                      transition={{ type: "spring", stiffness: 350, damping: 32 }}
                      className="relative overflow-hidden w-full"
                    >
                      <motion.div
                        className="flex w-[200%] items-start"
                        animate={{ x: authMode === "login" ? "0%" : "-50%" }}
                        transition={{ type: "spring", stiffness: 350, damping: 32 }}
                      >
                        {/* PANE 1: LOGIN FORM */}
                        <div ref={loginFormRef} className="w-1/2 pr-3 shrink-0">
                          <form onSubmit={handleLogin} className="space-y-4 text-xs sm:text-sm">
                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Alamat Email
                              </label>
                              <div className="relative">
                                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type="email"
                                  required
                                  placeholder="nama@email.com"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-bold text-gc-ink uppercase tracking-wider">
                                  Password Akun
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setForgotEmail(email);
                                    setForgotError(null);
                                    setForgotSuccess(null);
                                    setShowForgotModal(true);
                                  }}
                                  className="text-xs text-gc-accent hover:underline font-bold"
                                >
                                  Lupa Password?
                                </button>
                              </div>
                              <div className="relative">
                                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type={showPassword ? "text" : "password"}
                                  required
                                  placeholder="Minimal 6 karakter"
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  className="w-full pl-10 pr-10 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPassword(!showPassword)}
                                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink"
                                >
                                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                </button>
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={actionLoading}
                              className="w-full mt-4 py-3.5 px-4 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50"
                            >
                              {actionLoading ? (
                                <div className="w-5 h-5 border-2 border-gc-on-accent border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <>
                                  <span>Masuk ke Akun</span>
                                  <ArrowRight size={16} />
                                </>
                              )}
                            </button>
                          </form>
                        </div>

                        {/* PANE 2: REGISTER FORM */}
                        <div ref={registerFormRef} className="w-1/2 pl-3 shrink-0">
                          <form onSubmit={handleRegister} className="space-y-4 text-xs sm:text-sm">
                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Username Billing (IGN)
                              </label>
                              <div className="relative">
                                <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type="text"
                                  required
                                  placeholder="contoh: pro_gamer123"
                                  value={username}
                                  onChange={(e) => setUsername(e.target.value)}
                                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                              </div>
                              <span className="text-[11px] text-gc-muted block mt-1">
                                Huruf, angka, atau underscore 3 sampai 20 karakter untuk login PC.
                              </span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Nama Lengkap
                              </label>
                              <input
                                type="text"
                                placeholder="Nama asli atau nama panggilan"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                className="w-full px-4 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Nomor WhatsApp
                              </label>
                              <div className="relative">
                                <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type="tel"
                                  placeholder="0812xxxxxxxx"
                                  value={phone}
                                  onChange={(e) => setPhone(e.target.value)}
                                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Alamat Email
                              </label>
                              <div className="relative">
                                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type="email"
                                  required
                                  placeholder="nama@email.com"
                                  value={email}
                                  onChange={(e) => setEmail(e.target.value)}
                                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-gc-ink uppercase tracking-wider mb-1.5">
                                Password Akun
                              </label>
                              <div className="relative">
                                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" />
                                <input
                                  type={showPassword ? "text" : "password"}
                                  required
                                  placeholder="Minimal 6 karakter"
                                  value={password}
                                  onChange={(e) => setPassword(e.target.value)}
                                  className="w-full pl-10 pr-10 py-3 rounded-xl bg-gc-soft border border-gc-line text-gc-ink placeholder:text-gc-muted focus:outline-none focus:border-gc-accent transition font-medium"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowPassword(!showPassword)}
                                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink"
                                >
                                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                </button>
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={actionLoading}
                              className="w-full mt-4 py-3.5 px-4 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50"
                            >
                              {actionLoading ? (
                                <div className="w-5 h-5 border-2 border-gc-on-accent border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <>
                                  <span>Daftar Sekarang</span>
                                  <Sparkles size={16} />
                                </>
                              )}
                            </button>
                          </form>
                        </div>
                      </motion.div>
                    </motion.div>

                    {/* Divider */}
                    <div className="relative flex items-center justify-center my-5">
                      <div className="border-t border-gc-line w-full" />
                      <span className="bg-gc-panel px-3 text-[11px] font-bold tracking-widest text-gc-muted uppercase shrink-0">
                        Atau Lanjut Instan
                      </span>
                      <div className="border-t border-gc-line w-full" />
                    </div>

                    {/* Google 1-Click Login: Direct Google Identity Services (no supabase.co screen) with OAuth fallback */}
                    {GOOGLE_CLIENT_ID && (
                      <>
                        <Script
                          src="https://accounts.google.com/gsi/client"
                          strategy="afterInteractive"
                          onLoad={() => setGsiReady(true)}
                          onReady={() => setGsiReady(true)}
                        />
                        {/* Jangan display:none sebelum siap: Google mengukur wadahnya, tombolnya jadi terpotong. */}
                        <div className={`w-full flex flex-col items-center gap-2 ${gsiRendered ? "" : "h-0 overflow-hidden invisible"}`}>
                          <div ref={googleBtnRef} className="w-full flex justify-center min-h-[44px]" />
                          {googleLoading && (
                            <p className="text-xs font-semibold text-gc-muted inline-flex items-center gap-2">
                              <span className="w-3.5 h-3.5 border-2 border-gc-accent border-t-transparent rounded-full animate-spin" />
                              Memverifikasi akun Google...
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {(!GOOGLE_CLIENT_ID || !gsiRendered) && (
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={googleLoading || actionLoading}
                        className="w-full py-3.5 px-4 rounded-xl bg-gc-soft hover:bg-gc-hover border border-gc-line hover:border-gc-line-focus text-gc-ink font-extrabold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-3 transition active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed group"
                      >
                        {googleLoading ? (
                          <div className="w-5 h-5 border-2 border-gc-accent border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                            />
                          </svg>
                        )}
                        <span>{googleLoading ? "Menghubungkan Google..." : "Lanjut dengan Google"}</span>
                      </button>
                    )}

                    <div className="pt-4 border-t border-gc-line text-center">
                      <p className="text-xs sm:text-sm text-gc-muted font-medium">
                        {authMode === "login" ? "Belum punya akun member?" : "Sudah punya akun?"}{" "}
                        <button
                          type="button"
                          onClick={() => switchAuthMode(authMode === "login" ? "register" : "login")}
                          className="text-gc-accent font-extrabold hover:underline ml-1"
                        >
                          {authMode === "login" ? "Daftar di sini" : "Login di sini"}
                        </button>
                      </p>
                    </div>
                  </motion.div>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ── MODAL PANDUAN TOP UP KASIR ── */}
        <AnimatePresence>
          {showTopupInfoModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-gc-ink/45 dark:bg-gc-bg/80 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-7 max-w-md w-full shadow-xl relative"
              >
                <button
                  type="button"
                  onClick={() => setShowTopupInfoModal(false)}
                  aria-label="Tutup panduan top up"
                  className="absolute top-5 right-5 p-2 text-gc-muted hover:text-gc-ink rounded-xl hover:bg-gc-hover transition"
                >
                  <X size={20} />
                </button>

                <div className="flex items-center gap-3.5 mb-5">
                  <div className="w-12 h-12 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                    <CreditCard size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-gc-ink uppercase tracking-tight">
                      Cara Top Up Saldo Kasir
                    </h3>
                    <p className="text-xs sm:text-sm text-gc-muted">
                      Isi saldo deposit akun untuk booking PC gaming
                    </p>
                  </div>
                </div>

                <div className="space-y-3 text-xs sm:text-sm text-gc-muted mb-6">
                  <div className="p-4 rounded-xl bg-gc-soft border border-gc-line flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-gc-accent text-gc-on-accent font-extrabold flex items-center justify-center shrink-0 text-xs">
                      1
                    </div>
                    <div>
                      <span className="font-extrabold text-gc-ink block mb-0.5">Kunjungi Meja Operator</span>
                      Datangi kasir warnet dan sebutkan nickname akun ({profile?.username || "nama"}) atau kode ID {memberCode}.
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-gc-soft border border-gc-line flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-gc-accent text-gc-on-accent font-extrabold flex items-center justify-center shrink-0 text-xs">
                      2
                    </div>
                    <div>
                      <span className="font-extrabold text-gc-ink block mb-0.5">Pilih Nominal Pengisian</span>
                      Minimal top up Rp 5.000 dan maksimal saldo akun dibatasi Rp 1.000.000 demi keamanan.
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-gc-soft border border-gc-line flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-gc-accent text-gc-on-accent font-extrabold flex items-center justify-center shrink-0 text-xs">
                      3
                    </div>
                    <div>
                      <span className="font-extrabold text-gc-ink block mb-0.5">Saldo Masuk Seketika</span>
                      Operator akan memproses pembayaran tunai atau QRIS, dan saldo langsung bertambah di portal member ini.
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleCopyMemberId(memberCode)}
                    className="flex-1 py-3 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider transition flex items-center justify-center gap-2"
                  >
                    {copiedId ? <Check size={16} /> : <Copy size={16} />}
                    <span>{copiedId ? "ID Tersalin" : "Salin ID Member"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTopupInfoModal(false)}
                    className="px-5 py-3 rounded-xl bg-gc-soft hover:bg-gc-hover text-gc-ink font-bold text-xs sm:text-sm uppercase tracking-wider transition border border-gc-line"
                  >
                    Mengerti
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── MODAL UBAH DATA DIRI ── */}
        <AnimatePresence>
          {showProfileModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-gc-ink/45 dark:bg-gc-bg/80 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-7 max-w-md w-full shadow-xl relative max-h-[90dvh] overflow-y-auto"
              >
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  aria-label="Tutup modal ubah profil"
                  className="absolute top-5 right-5 p-2 text-gc-muted hover:text-gc-ink rounded-xl hover:bg-gc-hover transition"
                >
                  <X size={20} />
                </button>

                <div className="flex items-center gap-3.5 mb-5">
                  <div className="w-12 h-12 rounded-xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                    <Gamepad2 size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-gc-ink uppercase tracking-tight">
                      {isFirstTimeSetup ? "Lengkapi Identitas Member" : "Ubah Data Diri Member"}
                    </h3>
                    <p className="text-xs sm:text-sm text-gc-muted">
                      {isFirstTimeSetup
                        ? "Atur nickname, nomor WhatsApp, dan password PC supaya akun lu bisa dipakai main di warnet"
                        : "Perbarui identitas akun pemain GC-Net lu"}
                    </p>
                  </div>
                </div>

                {modalError && (
                  <div className="mb-4 p-3.5 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs sm:text-sm font-semibold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                <form onSubmit={handleSaveProfile} className="space-y-4 text-xs sm:text-sm">
                  <div>
                    <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Nickname Gaming (IGN)
                    </label>
                    <div className="relative">
                      <Gamepad2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        type="text"
                        value={modalUsername}
                        onChange={(e) => setModalUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                        placeholder="contoh: mindzevo, alucard_pro"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-gc-ink outline-none transition placeholder:text-gc-muted"
                        maxLength={20}
                        required
                      />
                    </div>
                    <span className="text-xs text-gc-muted block mt-1">
                      Hanya huruf kecil, angka, dan garis bawah 3 sampai 20 karakter. Tampil di PC warnet.
                    </span>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Nama Lengkap
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        type="text"
                        value={modalFullName}
                        onChange={(e) => setModalFullName(e.target.value)}
                        placeholder="Nama asli lu"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-gc-ink outline-none transition placeholder:text-gc-muted"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Nomor WhatsApp
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        type="tel"
                        value={modalPhone}
                        onChange={(e) => setModalPhone(e.target.value)}
                        placeholder="081234567890"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-gc-ink outline-none transition placeholder:text-gc-muted"
                        required
                      />
                    </div>
                    <span className="text-xs text-gc-muted block mt-1">
                      Operator warnet akan memanggil atau konfirmasi antrean via nomor ini.
                    </span>
                  </div>

                  <div>
                    <label htmlFor="pc-password" className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Password PC
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        id="pc-password"
                        type="password"
                        autoComplete="new-password"
                        value={modalPcPassword}
                        onChange={(e) => setModalPcPassword(e.target.value)}
                        placeholder={profile?.has_pc_password ? "Sudah dibuat, isi untuk mengganti" : "Belum dibuat"}
                        minLength={4}
                        maxLength={32}
                        required={!profile?.has_pc_password}
                        aria-describedby="pc-password-help"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-4 py-3 rounded-xl text-xs sm:text-sm font-bold text-gc-ink outline-none transition placeholder:text-gc-muted"
                      />
                    </div>
                    <span id="pc-password-help" className="text-xs text-gc-muted block mt-1">
                      Untuk login di PC warnet pakai nickname di atas, 4 sampai 32 karakter. Beda dari password web.
                      {profile?.has_pc_password && " Kosongkan kalau tidak diubah."}
                    </span>
                  </div>

                  <div className="pt-3 flex items-center justify-end gap-3">
                    {isFirstTimeSetup ? (
                      <button
                        type="button"
                        onClick={() => setShowProfileModal(false)}
                        className="px-5 py-3 rounded-xl border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs sm:text-sm font-bold uppercase transition"
                      >
                        Nanti Saja
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowProfileModal(false)}
                        className="px-5 py-3 rounded-xl border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs sm:text-sm font-bold uppercase transition"
                      >
                        Batal
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={modalLoading}
                      className="px-6 py-3 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider transition flex items-center gap-2"
                    >
                      {modalLoading ? (
                        <div className="w-5 h-5 rounded-full border-2 border-gc-on-accent border-t-transparent animate-spin" />
                      ) : (
                        <span>Simpan Data</span>
                      )}
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── MODAL LUPA PASSWORD ── */}
        <AnimatePresence>
          {showForgotModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-gc-ink/45 dark:bg-gc-bg/80 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 1 }}
                className="w-full max-w-md bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-7 shadow-xl space-y-5"
              >
                <div className="flex items-center justify-between border-b border-gc-line pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gc-soft border border-gc-line text-gc-accent flex items-center justify-center">
                      <Key size={18} />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-gc-ink">Pemulihan Password</h3>
                      <p className="text-xs text-gc-muted">Kirim tautan reset kata sandi ke email akun</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    aria-label="Tutup modal pemulihan password"
                    className="p-2 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover"
                  >
                    <X size={18} />
                  </button>
                </div>

                {forgotError && (
                  <div className="p-3.5 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs sm:text-sm font-semibold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{forgotError}</span>
                  </div>
                )}

                {forgotSuccess && (
                  <div className="p-3.5 rounded-xl bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-xs sm:text-sm font-semibold flex items-center gap-2">
                    <CheckCircle2 size={16} className="shrink-0" />
                    <span>{forgotSuccess}</span>
                  </div>
                )}

                {!forgotSuccess ? (
                  <form onSubmit={handleSendForgotPasswordEmail} className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                        Alamat Email Akun
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                        <input
                          type="email"
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="nama@email.com"
                          className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-4 py-3 rounded-xl text-xs sm:text-sm font-semibold text-gc-ink outline-none transition placeholder:text-gc-muted"
                          required
                        />
                      </div>
                      <span className="text-xs text-gc-muted block mt-1.5">
                        Tautan khusus untuk menyetel ulang password akan dikirim ke alamat email ini.
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-3 border-t border-gc-line">
                      <button
                        type="button"
                        onClick={() => setShowForgotModal(false)}
                        className="px-5 py-3 rounded-xl border border-gc-line bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs sm:text-sm font-bold transition"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSendingForgot}
                        className="px-6 py-3 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider transition flex items-center gap-2 disabled:opacity-50"
                      >
                        {isSendingForgot ? (
                          <div className="w-5 h-5 rounded-full border-2 border-gc-on-accent border-t-transparent animate-spin" />
                        ) : (
                          <>
                            <span>Kirim Tautan</span>
                            <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="pt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(false)}
                      className="px-6 py-3 rounded-xl bg-gc-soft hover:bg-gc-hover text-gc-ink text-xs sm:text-sm font-bold transition border border-gc-line"
                    >
                      Tutup
                    </button>
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── MODAL SETEL ULANG PASSWORD DARI LINK RECOVERY ── */}
        <AnimatePresence>
          {isRecoveryMode && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-gc-ink/45 dark:bg-gc-bg/80 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 1 }}
                className="w-full max-w-md bg-gc-panel border border-gc-line rounded-2xl p-6 sm:p-7 shadow-xl space-y-5"
              >
                <div className="flex items-center gap-3.5 border-b border-gc-line pb-4">
                  <div className="w-10 h-10 rounded-xl bg-gc-soft border border-gc-line text-gc-accent flex items-center justify-center">
                    <Key size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-gc-ink">Buat Password Baru</h3>
                    <p className="text-xs text-gc-muted">Atur kata sandi baru untuk akun GC-Net lu</p>
                  </div>
                </div>

                {recoveryError && (
                  <div className="p-3.5 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs sm:text-sm font-semibold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{recoveryError}</span>
                  </div>
                )}

                {recoverySuccess && (
                  <div className="p-3.5 rounded-xl bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-xs sm:text-sm font-semibold flex items-center gap-2">
                    <CheckCircle2 size={16} className="shrink-0" />
                    <span>{recoverySuccess}</span>
                  </div>
                )}

                <form onSubmit={handleUpdateRecoveryPassword} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Password Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        type={showRecoveryPassword ? "text" : "password"}
                        value={newRecoveryPassword}
                        onChange={(e) => setNewRecoveryPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-10 py-3 rounded-xl text-xs sm:text-sm font-semibold text-gc-ink outline-none transition placeholder:text-gc-muted"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowRecoveryPassword(!showRecoveryPassword)}
                        aria-label={showRecoveryPassword ? "Sembunyikan password" : "Tampilkan password"}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gc-muted hover:text-gc-ink"
                      >
                        {showRecoveryPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gc-ink uppercase tracking-wider block mb-1.5">
                      Ulangi Password Baru
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gc-muted" size={16} />
                      <input
                        type={showRecoveryPassword ? "text" : "password"}
                        value={confirmRecoveryPassword}
                        onChange={(e) => setConfirmRecoveryPassword(e.target.value)}
                        placeholder="Ulangi kata sandi di atas"
                        className="w-full bg-gc-soft border border-gc-line focus:border-gc-accent pl-10 pr-10 py-3 rounded-xl text-xs sm:text-sm font-semibold text-gc-ink outline-none transition placeholder:text-gc-muted"
                        required
                      />
                    </div>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"
                      disabled={isUpdatingPassword}
                      className="w-full py-3.5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-extrabold text-xs sm:text-sm uppercase tracking-wider transition flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isUpdatingPassword ? (
                        <div className="w-5 h-5 rounded-full border-2 border-gc-on-accent border-t-transparent animate-spin" />
                      ) : (
                        <span>Simpan Password & Masuk</span>
                      )}
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
