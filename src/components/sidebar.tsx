"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, X, LogOut, Calculator } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { supabase } from "@/lib/supabase";
import GcIcon from "@/components/gc-icon";

interface NavSubItem {
  href: string;
  label: string;
  matchTab: string;
}

interface NavItem {
  href: string;
  label: string;
  iconSrc: string;
  children?: NavSubItem[];
}

interface NavGroup {
  id: string;
  title: string;
  admin: boolean;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "warnet",
    title: "Operasional Warnet",
    admin: true,
    items: [
      { href: "/companion", label: "GC Hub Mobile", iconSrc: "/gcnet/icons/nav/nav-komputer.svg" },
      { href: "/data-booking", label: "Antrean Booking", iconSrc: "/gcnet/icons/badge/badge-clock.svg" },
      { href: "/admin/chat", label: "Chat Member", iconSrc: "/gcnet/icons/nav/nav-account.svg" },
      { href: "/admin/pembayaran", label: "Pembayaran & Bukti", iconSrc: "/gcnet/icons/action/act-qris.svg" },
      { href: "/data-pc", label: "Data PC & Spek", iconSrc: "/gcnet/icons/nav/nav-komputer.svg" },
    ],
  },
  {
    id: "pos",
    title: "Kasir & POS",
    admin: true,
    items: [
      { href: "/kasir", label: "Kasir POS", iconSrc: "/gcnet/icons/nav/nav-pos.svg" },
      { href: "/stok-kasir", label: "Stok Etalase", iconSrc: "/gcnet/icons/pos/pos-snack.svg" },
    ],
  },
  {
    id: "manajemen",
    title: "Manajemen",
    admin: true,
    items: [
      {
        href: "/paket-billing",
        label: "Paket Billing",
        iconSrc: "/gcnet/icons/nav/nav-harga.svg",
        children: [
          { href: "/paket-billing?tab=simulasi", label: "Simulasi Harga", matchTab: "simulasi" },
        ],
      },
      { href: "/rekap", label: "Rekap Keuangan", iconSrc: "/gcnet/icons/nav/nav-transaksi.svg" },
      { href: "/admin/members", label: "Kelola Member", iconSrc: "/gcnet/icons/nav/nav-account.svg" },
      { href: "/log", label: "Log Aktivitas", iconSrc: "/gcnet/icons/nav/nav-log.svg" },
      { href: "/admin/accounts", label: "Akun Staf", iconSrc: "/gcnet/icons/nav/nav-setting.svg" },
    ],
  },
  {
    id: "publik",
    title: "Portal Pelanggan",
    admin: false,
    items: [
      { href: "/", label: "Portal Depan", iconSrc: "/gcnet/icons/nav/nav-komputer.svg" },
      { href: "/booking", label: "Booking PC", iconSrc: "/gcnet/icons/action/act-add-time.svg" },
      { href: "/bayar", label: "Bayar Booking", iconSrc: "/gcnet/icons/action/act-qris.svg" },
      { href: "/specs", label: "Spek PC", iconSrc: "/gcnet/icons/nav/nav-harga.svg" },
      { href: "/member", label: "Area Member", iconSrc: "/gcnet/icons/nav/nav-account.svg" },
    ],
  },
];

function SidebarContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTabParam = searchParams.get("tab");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [memberUser, setMemberUser] = useState<any>(null);
  const [memberProfileUsername, setMemberProfileUsername] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isDark, setIsDark] = useState(false);

  const [clickCount, setClickCount] = useState(0);
  const [lastClickTime, setLastClickTime] = useState(0);

  const handleSecretTrigger = () => {
    const now = Date.now();
    if (now - lastClickTime < 700) {
      const next = clickCount + 1;
      if (next >= 3) {
        setClickCount(0);
        window.location.href = "/login";
      } else {
        setClickCount(next);
      }
    } else {
      setClickCount(1);
    }
    setLastClickTime(now);
  };

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("gcnet-theme", nextDark ? "dark" : "light");
    } catch (_) {}
  };

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains("dark"));

    const checkAuth = async () => {
      try {
        const res = await fetch("/api/auth/verify");
        if (res.ok) {
          const data = await res.json();
          const authed = Boolean(data.authenticated);
          setIsUnlocked(authed);
          return authed;
        } else {
          setIsUnlocked(false);
          return false;
        }
      } catch {
        setIsUnlocked(false);
        return false;
      }
    };

    const fetchPending = async () => {
      try {
        const res = await fetch("/api/data", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const count = (data?.bookings || []).filter((b: any) => b.status === "pending").length;
          setPendingCount(count);
        }
      } catch (_) {}
    };

    const fetchUnreadChat = async () => {
      try {
        const res = await fetch("/api/chat/messages?unread_only=1", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (typeof data?.unread === "number") {
            setUnreadChatCount(data.unread);
          }
        }
      } catch (_) {}
    };

    const syncMemberProfile = async (user: any) => {
      setMemberUser(user || null);
      if (!user?.id) {
        setMemberProfileUsername(null);
        return;
      }
      try {
        const { data } = await supabase
          .from("members")
          .select("username")
          .eq("id", user.id)
          .maybeSingle();
        setMemberProfileUsername(data?.username || null);
      } catch (_) {
        setMemberProfileUsername(null);
      }
    };

    checkAuth().then((authed) => {
      if (authed) {
        fetchPending();
        fetchUnreadChat();
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      syncMemberProfile(session?.user || null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      syncMemberProfile(session?.user || null);
    });

    const interval = setInterval(async () => {
      if (document.hidden) return;
      const authed = await checkAuth();
      if (authed) {
        fetchPending();
        fetchUnreadChat();
      }
    }, 30000);

    return () => {
      clearInterval(interval);
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    document.cookie = "admin_unlocked=; path=/; max-age=0";
    document.cookie = "admin_forever=; path=/; max-age=0";
    setIsUnlocked(false);
    window.location.href = "/";
  };

  const handleMemberLogout = async () => {
    await supabase.auth.signOut();
    setMemberUser(null);
    if (pathname === "/member") {
      window.location.reload();
    }
  };

  const visibleGroups = !mounted
    ? NAV_GROUPS.filter((g) => !g.admin)
    : NAV_GROUPS.filter((g) => !g.admin || isUnlocked);
  const showGroupHeaders = visibleGroups.length > 1;
  const memberDisplayName =
    memberProfileUsername ||
    memberUser?.user_metadata?.username ||
    memberUser?.email?.split("@")[0] ||
    "Member";

  const wordmarkSrc = isDark
    ? "/gcnet/brand/wordmark-sidebar-horizontal-dark.svg?v=2"
    : "/gcnet/brand/wordmark-sidebar-horizontal.svg?v=2";

  const renderNavGroups = (onItemClick?: () => void) => (
    <div className="space-y-3">
      {visibleGroups.map((group, groupIdx) => (
        <div
          key={group.id}
          className={groupIdx > 0 ? "pt-3 border-t border-gc-line" : ""}
        >
          {showGroupHeaders && (
            <p className="px-3 mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-gc-muted">
              {group.title}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const activeChild = item.children?.find(
                (c) => pathname === item.href && activeTabParam === c.matchTab
              );
              const isActive = pathname === item.href && !activeChild;
              const isBookingTab = item.href === "/data-booking";
              const isChatTab = item.href === "/admin/chat";

              return (
                <div key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onItemClick}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isActive
                        ? "bg-gc-accent text-gc-on-accent font-bold shadow-xs"
                        : activeChild
                          ? "text-gc-accent bg-gc-panel/70 font-bold"
                          : "text-gc-rail-ink hover:bg-gc-panel hover:text-gc-accent"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <GcIcon src={item.iconSrc} size={17} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    {isBookingTab && pendingCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-gc-red text-white text-[11px] font-mono font-bold rounded-full tabular-nums">
                        {pendingCount}
                      </span>
                    )}
                    {isChatTab && unreadChatCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-gc-red text-white text-[11px] font-mono font-bold rounded-full tabular-nums">
                        {unreadChatCount}
                      </span>
                    )}
                  </Link>

                  {item.children && item.children.length > 0 && (
                    <div className="ml-5 pl-3 mt-1 space-y-0.5 border-l-2 border-gc-line">
                      {item.children.map((sub) => {
                        const isSubActive = pathname === item.href && activeTabParam === sub.matchTab;
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={onItemClick}
                            aria-current={isSubActive ? "page" : undefined}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                              isSubActive
                                ? "bg-gc-accent text-gc-on-accent font-bold shadow-xs"
                                : "text-gc-muted hover:bg-gc-panel hover:text-gc-accent"
                            }`}
                          >
                            <Calculator size={14} className="shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Mobile Topbar */}
      <div className="md:hidden flex items-center justify-between px-4 h-14 bg-gc-rail sticky top-0 z-50 border-b border-gc-line">
        <div
          onClick={handleSecretTrigger}
          className="flex items-center gap-2.5 cursor-pointer select-none active:opacity-80"
          title="GC Net"
        >
          <img
            src="/gcnet/brand/logo-mark.svg"
            alt="GC Net"
            width={30}
            height={30}
            className="w-[30px] h-[30px] shrink-0"
          />
          <img
            src={wordmarkSrc}
            alt="GC Net"
            className="h-5 w-auto"
          />
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Ganti ke Tokyo Light" : "Ganti ke Tokyo Night"}
            className="w-8 h-8 rounded-lg bg-gc-panel border border-gc-line text-gc-ink hover:bg-gc-hover transition flex items-center justify-center"
          >
            <GcIcon
              src={isDark ? "/gcnet/icons/ui/ui-sun.svg" : "/gcnet/icons/ui/ui-moon.svg"}
              size={16}
            />
          </button>

          {memberUser && (
            <Link
              href="/member"
              className="px-2.5 py-1 bg-gc-panel border border-gc-line text-gc-ink text-xs font-bold rounded-lg hover:bg-gc-hover transition flex items-center gap-1.5 max-w-[130px] truncate"
              title={`Sesi Member: @${memberDisplayName}`}
            >
              <img
                src="/gcnet/images/avatars/avatar-cat-1.png"
                alt=""
                width={18}
                height={18}
                className="w-[18px] h-[18px] rounded-full shrink-0"
              />
              <span className="truncate">@{memberDisplayName}</span>
            </Link>
          )}

          {isUnlocked ? (
            <button
              onClick={handleLogout}
              className="px-2.5 py-1 bg-gc-red-soft text-gc-red border border-gc-red/25 text-xs font-bold uppercase rounded-lg transition"
              title="Keluar dari sesi operator"
            >
              Keluar OP
            </button>
          ) : !memberUser && (
            <Link
              href="/member"
              className="px-2.5 py-1.5 bg-gc-accent text-gc-on-accent text-[11px] font-bold rounded-lg hover:bg-gc-accent-hover transition flex items-center gap-1.5"
            >
              <GcIcon src="/gcnet/icons/nav/nav-account.svg" size={13} />
              <span>Member</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
            aria-expanded={mobileOpen}
            className="text-gc-ink hover:bg-gc-hover z-10 p-1.5 rounded-lg transition"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      <div className="flex z-40">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex w-64 flex-col border-r border-gc-line bg-gc-rail shrink-0 fixed h-screen overflow-y-auto">
          {/* Brand Header dengan Logo Kucing Animasi Vektor */}
          <div className="px-5 py-5 border-b border-gc-line">
            <div
              onClick={handleSecretTrigger}
              className="flex items-center gap-3 cursor-pointer select-none group"
              title="GC Net"
            >
              <img
                src="/gcnet/animated/gc-logo-animated.svg"
                alt="GC Net Logo"
                width={44}
                height={44}
                className="w-11 h-11 shrink-0 transition-transform duration-200 group-hover:scale-105"
              />
              <div className="min-w-0 flex flex-col">
                <img
                  src={wordmarkSrc}
                  alt="GC Net"
                  className="h-6 w-auto self-start"
                />
                <span className="text-[11px] font-semibold text-gc-muted mt-0.5">
                  Booking & Arena
                </span>
              </div>
            </div>
          </div>

          <nav className="flex-1 px-3 py-4 overflow-y-auto">
            {renderNavGroups()}
          </nav>

          {/* Desktop Footer: Theme Switch & Auth */}
          <div className="p-3.5 border-t border-gc-line mt-auto space-y-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-gc-panel border border-gc-line text-xs font-bold text-gc-ink hover:border-gc-line-focus transition"
            >
              <span className="flex items-center gap-2">
                <GcIcon
                  src={isDark ? "/gcnet/icons/ui/ui-moon.svg" : "/gcnet/icons/ui/ui-sun.svg"}
                  size={15}
                  className="text-gc-accent"
                />
                <span>{isDark ? "Tokyo Night" : "Tokyo Light"}</span>
              </span>
              <span className="text-[11px] font-normal text-gc-muted">Ganti</span>
            </button>

            {memberUser && (
              <div className="flex items-center justify-between text-xs py-2 px-2.5 bg-gc-panel border border-gc-line rounded-lg">
                <Link href="/member" className="flex items-center gap-2 truncate group min-w-0" title={`Akun Member: @${memberDisplayName}`}>
                  <img
                    src="/gcnet/images/avatars/avatar-cat-1.png"
                    alt=""
                    width={22}
                    height={22}
                    className="w-[22px] h-[22px] rounded-full shrink-0"
                  />
                  <span className="text-gc-ink group-hover:text-gc-accent font-bold text-xs truncate">
                    @{memberDisplayName}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleMemberLogout}
                  className="text-xs text-gc-red font-bold transition ml-2 shrink-0 hover:underline"
                  title="Logout sesi akun member"
                >
                  Keluar
                </button>
              </div>
            )}

            {isUnlocked ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-gc-red bg-gc-red-soft hover:opacity-90 border border-gc-red/20 transition active:scale-[0.98]"
                title="Logout sesi kasir/operator"
              >
                <LogOut size={15} />
                Keluar Operator
              </button>
            ) : !memberUser && (
              <div
                onClick={handleSecretTrigger}
                className="text-center text-[11px] text-gc-muted hover:text-gc-ink cursor-pointer select-none transition py-1 font-mono"
                title="GC Net"
              >
                GC Net
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Sidebar Overlay */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", bounce: 0, duration: 0.35 }}
              className="md:hidden fixed inset-0 top-14 bg-gc-rail z-40 border-t border-gc-line overflow-y-auto"
            >
              <div className="px-4 py-4 flex flex-col min-h-[calc(100dvh-3.5rem)]">
                {renderNavGroups(() => setMobileOpen(false))}

                <div className="flex-1" />

                <div className="border-t border-gc-line pt-3 mt-2 space-y-2">
                  {memberUser && (
                    <div className="flex items-center justify-between text-xs py-2.5 px-3 bg-gc-panel border border-gc-line rounded-lg">
                      <Link
                        href="/member"
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center gap-2 truncate group min-w-0"
                      >
                        <img
                          src="/gcnet/images/avatars/avatar-cat-1.png"
                          alt=""
                          width={22}
                          height={22}
                          className="w-[22px] h-[22px] rounded-full shrink-0"
                        />
                        <span className="text-gc-ink font-bold text-xs truncate">
                          @{memberDisplayName}
                        </span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          handleMemberLogout();
                        }}
                        className="text-xs text-gc-red font-bold transition ml-2 shrink-0 hover:underline"
                      >
                        Keluar
                      </button>
                    </div>
                  )}

                  {isUnlocked ? (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold text-gc-red bg-gc-red-soft border border-gc-red/20 transition"
                    >
                      <LogOut size={16} />
                      Keluar Operator
                    </button>
                  ) : !memberUser && (
                    <div
                      onClick={() => {
                        setMobileOpen(false);
                        handleSecretTrigger();
                      }}
                      className="text-center text-[11px] text-gc-muted cursor-pointer select-none transition py-2 font-mono"
                    >
                      GC Net
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Placeholder for desktop to push content */}
        <div className="hidden md:block w-64 shrink-0" />
      </div>
    </>
  );
}

export default function Sidebar() {
  return (
    <Suspense fallback={<div className="hidden md:block w-64 shrink-0" />}>
      <SidebarContent />
    </Suspense>
  );
}
