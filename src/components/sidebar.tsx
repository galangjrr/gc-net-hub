"use client";

import { faceSrc } from "@/components/tier";
import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, X, LogOut, Calculator, PanelLeftClose, PanelLeftOpen } from "lucide-react";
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
  const [collapsed, setCollapsed] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [memberUser, setMemberUser] = useState<any>(null);
  const [memberProfileUsername, setMemberProfileUsername] = useState<string | null>(null);
  const [memberFace, setMemberFace] = useState(faceSrc({}));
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

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("gcnet-sidebar-collapsed", next ? "1" : "0");
      } catch (_) {}
      return next;
    });
  };

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains("dark"));
    try {
      if (localStorage.getItem("gcnet-sidebar-collapsed") === "1") {
        setCollapsed(true);
      }
    } catch (_) {}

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
          .select("username, avatar_idx, member_photos(photo)")
          .eq("id", user.id)
          .maybeSingle();
        setMemberProfileUsername(data?.username || null);
        const photos = data?.member_photos as { photo: string } | { photo: string }[] | null | undefined;
        setMemberFace(faceSrc({ avatar_idx: data?.avatar_idx, photo: (Array.isArray(photos) ? photos[0] : photos)?.photo }));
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

  useEffect(() => {
    const show = (e: Event) => setMemberFace((e as CustomEvent<string>).detail);
    window.addEventListener("gc-member-face", show);
    return () => window.removeEventListener("gc-member-face", show);
  }, []);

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

  const renderNavGroups = (onItemClick?: () => void, isCompact = false) => (
    <div className="space-y-3">
      {visibleGroups.map((group, groupIdx) => (
        <div
          key={group.id}
          className={groupIdx > 0 ? "pt-3 border-t border-gc-line" : ""}
        >
          {showGroupHeaders && !isCompact && (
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
              const badgeCount = isBookingTab
                ? pendingCount
                : isChatTab
                ? unreadChatCount
                : 0;

              return (
                <div key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onItemClick}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={isCompact ? item.label : undefined}
                    title={isCompact ? item.label : undefined}
                    className={`relative flex items-center rounded-lg text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${
                      isCompact ? "justify-center px-0 py-2.5" : "justify-between px-3 py-2"
                    } ${
                      isActive
                        ? "bg-gc-accent text-gc-on-accent font-bold shadow-xs"
                        : activeChild
                          ? "text-gc-accent bg-gc-panel/70 font-bold"
                          : "text-gc-rail-ink hover:bg-gc-panel hover:text-gc-accent"
                    }`}
                  >
                    <div className={`flex items-center min-w-0 ${isCompact ? "justify-center" : "gap-3"}`}>
                      <GcIcon src={item.iconSrc} size={17} />
                      {!isCompact && <span className="truncate">{item.label}</span>}
                    </div>
                    {badgeCount > 0 && (
                      <span
                        className={
                          isCompact
                            ? "absolute top-0.5 right-1 min-w-[16px] h-4 px-1 bg-gc-red text-white text-[10px] font-mono font-bold rounded-full tabular-nums flex items-center justify-center leading-none"
                            : "px-1.5 py-0.5 bg-gc-red text-white text-[11px] font-mono font-bold rounded-full tabular-nums"
                        }
                      >
                        {badgeCount}
                      </span>
                    )}
                  </Link>

                  {item.children && item.children.length > 0 && (
                    <div
                      className={
                        isCompact
                          ? "mt-0.5 space-y-0.5"
                          : "ml-5 pl-3 mt-1 space-y-0.5 border-l-2 border-gc-line"
                      }
                    >
                      {item.children.map((sub) => {
                        const isSubActive = pathname === item.href && activeTabParam === sub.matchTab;
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={onItemClick}
                            aria-current={isSubActive ? "page" : undefined}
                            aria-label={isCompact ? sub.label : undefined}
                            title={isCompact ? sub.label : undefined}
                            className={`flex items-center rounded-lg text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                              isCompact ? "justify-center py-2" : "gap-2 px-2.5 py-1.5"
                            } ${
                              isSubActive
                                ? "bg-gc-accent text-gc-on-accent font-bold shadow-xs"
                                : "text-gc-muted hover:bg-gc-panel hover:text-gc-accent"
                            }`}
                          >
                            <Calculator size={14} className="shrink-0" />
                            {!isCompact && <span className="truncate">{sub.label}</span>}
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
            className="w-10 h-10 rounded-lg bg-gc-panel border border-gc-line text-gc-ink hover:bg-gc-hover transition flex items-center justify-center"
          >
            <GcIcon
              src={isDark ? "/gcnet/icons/ui/ui-sun.svg" : "/gcnet/icons/ui/ui-moon.svg"}
              size={16}
            />
          </button>

          {memberUser && (
            <Link
              href="/member"
              className="h-10 px-2.5 bg-gc-panel border border-gc-line text-gc-ink text-xs font-bold rounded-lg hover:bg-gc-hover transition flex items-center gap-1.5 max-w-[120px]"
              title={`Sesi Member: @${memberDisplayName}`}
            >
              <img
                src={memberFace}
                alt=""
                width={18}
                height={18}
                className="w-[18px] h-[18px] rounded-full object-cover shrink-0"
              />
              <span className="truncate">@{memberDisplayName}</span>
            </Link>
          )}

          {!memberUser && (
            <Link
              href="/member"
              className="h-10 px-3 bg-gc-accent text-gc-on-accent text-xs font-bold rounded-lg hover:bg-gc-accent-hover transition flex items-center gap-1.5"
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
            className="w-10 h-10 -mr-2 flex items-center justify-center text-gc-ink hover:bg-gc-hover z-10 rounded-lg transition"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      <div className="flex z-40">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden md:flex flex-col border-r border-gc-line bg-gc-rail shrink-0 fixed h-screen overflow-y-auto transition-[width] duration-200 ease-out ${
            collapsed ? "w-[72px]" : "w-64"
          }`}
        >
          {/* Brand Header dengan Logo Kucing Animasi Vektor */}
          <div className={`border-b border-gc-line ${collapsed ? "px-2.5 py-3.5" : "px-4 py-4"}`}>
            {collapsed ? (
              <div className="flex flex-col items-center gap-2.5">
                <div
                  onClick={handleSecretTrigger}
                  className="cursor-pointer select-none group"
                  title="GC Net"
                >
                  <img
                    src="/gcnet/animated/gc-logo-animated.svg"
                    alt="GC Net Logo"
                    width={36}
                    height={36}
                    className="w-9 h-9 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  />
                </div>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Buka sidebar"
                  title="Buka sidebar"
                  className="w-9 h-8 rounded-lg bg-gc-panel border border-gc-line text-gc-muted hover:text-gc-ink hover:border-gc-line-focus transition flex items-center justify-center"
                >
                  <PanelLeftOpen size={15} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div
                  onClick={handleSecretTrigger}
                  className="flex items-center gap-2.5 cursor-pointer select-none group min-w-0"
                  title="GC Net"
                >
                  <img
                    src="/gcnet/animated/gc-logo-animated.svg"
                    alt="GC Net Logo"
                    width={40}
                    height={40}
                    className="w-10 h-10 shrink-0 transition-transform duration-200 group-hover:scale-105"
                  />
                  <div className="min-w-0 flex flex-col">
                    <img
                      src={wordmarkSrc}
                      alt="GC Net"
                      className="h-5 w-auto self-start"
                    />
                    <span className="text-[11px] font-semibold text-gc-muted mt-0.5 truncate">
                      Booking &amp; Arena
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Lipat sidebar"
                  title="Lipat sidebar"
                  className="w-8 h-8 rounded-lg bg-gc-panel border border-gc-line text-gc-muted hover:text-gc-ink hover:border-gc-line-focus transition flex items-center justify-center shrink-0"
                >
                  <PanelLeftClose size={15} />
                </button>
              </div>
            )}
          </div>

          <nav className={`flex-1 py-4 overflow-y-auto ${collapsed ? "px-2" : "px-3"}`}>
            {renderNavGroups(undefined, collapsed)}
          </nav>

          {/* Desktop Footer: Theme Switch & Auth */}
          <div className={`border-t border-gc-line mt-auto space-y-2 ${collapsed ? "p-2.5" : "p-3.5"}`}>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Ganti ke Tokyo Light" : "Ganti ke Tokyo Night"}
              title={isDark ? "Tokyo Night (klik ganti tema)" : "Tokyo Light (klik ganti tema)"}
              className={`w-full flex items-center rounded-lg bg-gc-panel border border-gc-line text-xs font-bold text-gc-ink hover:border-gc-line-focus transition ${
                collapsed ? "justify-center h-9 px-0" : "justify-between px-3 py-2"
              }`}
            >
              <span className="flex items-center gap-2">
                <GcIcon
                  src={isDark ? "/gcnet/icons/ui/ui-moon.svg" : "/gcnet/icons/ui/ui-sun.svg"}
                  size={15}
                  className="text-gc-accent"
                />
                {!collapsed && <span>{isDark ? "Tokyo Night" : "Tokyo Light"}</span>}
              </span>
              {!collapsed && <span className="text-[11px] font-normal text-gc-muted">Ganti</span>}
            </button>

            {memberUser && (
              collapsed ? (
                <Link
                  href="/member"
                  className="w-full h-9 flex items-center justify-center bg-gc-panel border border-gc-line hover:border-gc-line-focus rounded-lg transition"
                  title={`Akun Member: @${memberDisplayName}`}
                  aria-label={`Akun Member ${memberDisplayName}`}
                >
                  <img
                    src={memberFace}
                    alt=""
                    width={22}
                    height={22}
                    className="w-[22px] h-[22px] rounded-full object-cover shrink-0"
                  />
                </Link>
              ) : (
                <div className="flex items-center justify-between text-xs py-2 px-2.5 bg-gc-panel border border-gc-line rounded-lg">
                  <Link href="/member" className="flex items-center gap-2 truncate group min-w-0" title={`Akun Member: @${memberDisplayName}`}>
                    <img
                      src={memberFace}
                      alt=""
                      width={22}
                      height={22}
                      className="w-[22px] h-[22px] rounded-full object-cover shrink-0"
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
              )
            )}

            {isUnlocked ? (
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Keluar Operator"
                className={`w-full flex items-center justify-center gap-2 rounded-lg text-xs font-bold text-gc-red bg-gc-red-soft hover:opacity-90 border border-gc-red/20 transition active:scale-[0.98] ${
                  collapsed ? "h-9 px-0" : "px-3 py-2"
                }`}
                title="Logout sesi kasir/operator"
              >
                <LogOut size={15} />
                {!collapsed && <span>Keluar Operator</span>}
              </button>
            ) : !memberUser && (
              <div
                onClick={handleSecretTrigger}
                className="text-center text-[11px] text-gc-muted hover:text-gc-ink cursor-pointer select-none transition py-1 font-mono"
                title="GC Net"
              >
                {collapsed ? "GC" : "GC Net"}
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
                {(memberUser || isUnlocked) && (
                  <div className="mb-4 bg-gc-panel border border-gc-line rounded-xl divide-y divide-gc-line text-sm font-bold">
                    {memberUser && (
                      <div className="flex items-center justify-between pl-3">
                        <Link
                          href="/member"
                          onClick={() => setMobileOpen(false)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 h-12 text-gc-ink"
                        >
                          <img
                            src={memberFace}
                            alt=""
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded-full object-cover shrink-0"
                          />
                          <span className="truncate">@{memberDisplayName}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileOpen(false);
                            handleMemberLogout();
                          }}
                          aria-label="Keluar dari akun member"
                          className="h-12 px-4 shrink-0 text-gc-red"
                        >
                          Keluar
                        </button>
                      </div>
                    )}
                    {isUnlocked && (
                      <div className="flex items-center justify-between pl-3">
                        <span className="flex items-center gap-2.5 text-gc-ink">
                          <span className="w-6 h-6 flex items-center justify-center shrink-0">
                            <GcIcon src="/gcnet/icons/nav/nav-pos.svg" size={18} className="text-gc-accent" />
                          </span>
                          Mode Operator
                        </span>
                        <button
                          type="button"
                          onClick={handleLogout}
                          aria-label="Keluar dari mode operator"
                          className="h-12 px-4 shrink-0 text-gc-red"
                        >
                          Keluar
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {renderNavGroups(() => setMobileOpen(false))}

                <div className="flex-1" />

                {!isUnlocked && !memberUser && (
                  <div
                    onClick={() => {
                      setMobileOpen(false);
                      handleSecretTrigger();
                    }}
                    className="border-t border-gc-line text-center text-[11px] text-gc-muted cursor-pointer select-none transition pt-4 pb-2 mt-2 font-mono"
                  >
                    GC Net
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Placeholder for desktop to push content */}
        <div
          className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
            collapsed ? "w-[72px]" : "w-64"
          }`}
        />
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
