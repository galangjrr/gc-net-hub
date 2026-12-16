"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  MessageSquare,
  Send,
  RotateCw,
  ChevronLeft,
  Headphones,
  User,
  CheckCheck,
  Search,
  AlertCircle,
} from "lucide-react";
import PinGuard from "@/components/PinGuard";

interface ChatMessage {
  id: string;
  member_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: "member" | "operator";
  message: string;
  created_at: string;
  is_read?: boolean;
}

interface ThreadSummary {
  memberId: string;
  memberName: string;
  messages: ChatMessage[];
  lastMessage: ChatMessage;
  unreadCount: number;
}

const QUICK_REPLIES = [
  "Siap bro, sebentar ya kami cek dulu.",
  "PC sudah siap, silakan langsung masuk ya.",
  "Pembayaran sudah kami terima, terima kasih!",
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    }).replace(".", ":");
  } catch {
    return "";
  }
}

function formatDateBadge(iso: string): string {
  try {
    const d = new Date(iso);
    const today = new Date();
    const isToday =
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();
    if (isToday) return "Hari ini";
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

export default function AdminChatInboxPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/chat/messages", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Gagal memuat pesan member.");
      }
      setMessages(Array.isArray(json.data) ? json.data : []);
      setError(null);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Gagal memuat pesan member.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const markThreadRead = useCallback(async (memberId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.member_id === memberId && m.sender_role === "member"
          ? { ...m, is_read: true }
          : m
      )
    );
    try {
      await fetch("/api/chat/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member_id: memberId }),
      });
    } catch {
      // Non-blocking: unread will resync on next poll
    }
  }, []);

  useEffect(() => {
    loadMessages(false);
    const interval = setInterval(() => {
      if (!document.hidden) loadMessages(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [loadMessages]);

  const threads = useMemo<ThreadSummary[]>(() => {
    const map = new Map<string, ChatMessage[]>();
    for (const msg of messages) {
      const ownerId = msg.member_id || (msg.sender_role === "member" ? msg.sender_id : "");
      if (!ownerId) continue;
      const list = map.get(ownerId) || [];
      list.push(msg);
      map.set(ownerId, list);
    }

    const list: ThreadSummary[] = [];
    for (const [memberId, listMsgs] of map.entries()) {
      const sorted = [...listMsgs].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      const memberMsg = [...sorted].reverse().find((m) => m.sender_role === "member");
      const lastMessage = sorted[sorted.length - 1];
      const unreadCount = sorted.filter((m) => m.sender_role === "member" && !m.is_read).length;
      list.push({
        memberId,
        memberName: memberMsg?.sender_name || `Member ${memberId.slice(0, 6)}`,
        messages: sorted,
        lastMessage,
        unreadCount,
      });
    }

    return list.sort(
      (a, b) =>
        new Date(b.lastMessage.created_at).getTime() -
        new Date(a.lastMessage.created_at).getTime()
    );
  }, [messages]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.memberName.toLowerCase().includes(q) ||
        t.lastMessage.message.toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

  // Auto-select first thread on desktop when data arrives
  useEffect(() => {
    if (!selectedMemberId && threads.length > 0) {
      setSelectedMemberId(threads[0].memberId);
    }
  }, [threads, selectedMemberId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.memberId === selectedMemberId) || null,
    [threads, selectedMemberId]
  );

  // Mark active thread as read whenever selected or new unread message arrives
  useEffect(() => {
    if (activeThread && activeThread.unreadCount > 0) {
      markThreadRead(activeThread.memberId);
    }
  }, [activeThread, markThreadRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeThread?.messages.length]);

  const totalUnread = useMemo(
    () => threads.reduce((acc, t) => acc + t.unreadCount, 0),
    [threads]
  );

  const handleSelectThread = (memberId: string) => {
    setSelectedMemberId(memberId);
    setMobileShowThread(true);
    setSendError(null);
  };

  const handleSendReply = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const content = (preset ?? replyText).trim();
    if (!content || sending || !activeThread) return;

    if (!preset) setReplyText("");
    setSendError(null);
    setSending(true);

    try {
      const res = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          member_id: activeThread.memberId,
          message: content,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json?.error || "Gagal mengirim balasan.");
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === json.data.id)) return prev;
        return [...prev, json.data];
      });
    } catch (err) {
      if (!preset) setReplyText(content);
      setSendError(err instanceof Error ? err.message : "Gagal mengirim balasan.");
    } finally {
      setSending(false);
    }
  };

  return (
    <PinGuard>
      <div className="min-h-screen bg-gc-bg text-gc-ink p-4 md:p-6 lg:p-8 flex flex-col">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shadow-xs shrink-0">
              <MessageSquare size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-gc-ink uppercase">
                  Inbox Chat Member
                </h1>
                {totalUnread > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-gc-accent text-gc-on-accent text-[11px] font-mono font-bold tabular-nums">
                    {totalUnread} baru
                  </span>
                )}
              </div>
              <p className="text-xs text-gc-muted">
                Balasan bersifat privat per member dan langsung masuk ke widget HP mereka
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadMessages(false)}
            disabled={refreshing}
            className="h-9 px-3.5 rounded-lg bg-gc-panel hover:bg-gc-hover border border-gc-line text-gc-ink text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <RotateCw size={14} className={refreshing ? "animate-spin" : ""} />
            Segarkan
          </button>
        </div>

        {/* Error State */}
        {error && (
          <div
            role="alert"
            className="mb-4 p-3.5 rounded-xl bg-gc-red-soft border border-gc-red/30 text-gc-red text-xs font-semibold flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadMessages(false)}
              className="px-2.5 py-1 rounded-md bg-gc-panel border border-gc-red/30 text-gc-red text-[11px] font-bold hover:opacity-90"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 flex-1 min-h-[540px]">
            <div className="rounded-2xl bg-gc-panel border border-gc-line p-4 space-y-3">
              <div className="h-9 rounded-lg bg-gc-soft animate-pulse" />
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-gc-soft/70 animate-pulse" />
              ))}
            </div>
            <div className="hidden lg:flex rounded-2xl bg-gc-panel border border-gc-line p-5 flex-col justify-between">
              <div className="h-12 w-56 rounded-lg bg-gc-soft animate-pulse" />
              <div className="space-y-3 my-auto">
                <div className="h-12 w-2/3 rounded-xl bg-gc-soft/70 animate-pulse" />
                <div className="h-12 w-1/2 ml-auto rounded-xl bg-gc-soft/70 animate-pulse" />
              </div>
              <div className="h-11 rounded-xl bg-gc-soft animate-pulse" />
            </div>
          </div>
        ) : threads.length === 0 ? (
          /* Empty State */
          <div className="flex-1 min-h-[420px] rounded-2xl bg-gc-panel border border-gc-line flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-gc-soft border border-gc-line flex items-center justify-center text-gc-muted mb-3">
              <Headphones size={22} />
            </div>
            <h2 className="text-sm font-extrabold text-gc-ink">Belum ada pesan masuk dari member</h2>
            <p className="text-xs text-gc-muted mt-1 max-w-sm">
              Begitu member mengirim pesan lewat tombol Chat Kasir di halaman Area Member, percakapannya otomatis muncul di sini.
            </p>
          </div>
        ) : (
          /* Master-Detail Chat Inbox */
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 flex-1 min-h-[560px] max-h-[calc(100vh-170px)]">
            {/* Thread List */}
            <aside
              className={`${
                mobileShowThread ? "hidden lg:flex" : "flex"
              } flex-col rounded-2xl bg-gc-panel border border-gc-line overflow-hidden`}
            >
              <div className="p-3 border-b border-gc-line bg-gc-soft/40">
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gc-muted pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama member atau isi chat..."
                    aria-label="Cari percakapan member"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-gc-panel border border-gc-line text-xs text-gc-ink placeholder:text-gc-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus:border-gc-accent transition"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-gc-line/60">
                {filteredThreads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gc-muted">
                    Tidak ada percakapan yang cocok.
                  </div>
                ) : (
                  filteredThreads.map((thread) => {
                    const isSelected = activeThread?.memberId === thread.memberId;
                    return (
                      <button
                        key={thread.memberId}
                        type="button"
                        onClick={() => handleSelectThread(thread.memberId)}
                        className={`w-full text-left px-3.5 py-3 transition flex items-start gap-3 ${
                          isSelected
                            ? "bg-gc-soft border-l-2 border-l-gc-accent"
                            : "hover:bg-gc-hover/60"
                        }`}
                      >
                        <div className="w-9 h-9 rounded-full bg-gc-bg border border-gc-line flex items-center justify-center text-gc-accent shrink-0 mt-0.5">
                          <User size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-gc-ink truncate">
                              {thread.memberName}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-gc-muted shrink-0">
                              {formatTime(thread.lastMessage.created_at)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[11px] text-gc-muted truncate">
                              {thread.lastMessage.sender_role === "operator" ? "Anda: " : ""}
                              {thread.lastMessage.message}
                            </p>
                            {thread.unreadCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-gc-accent text-gc-on-accent text-[10px] font-mono font-bold tabular-nums shrink-0">
                                {thread.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Active Conversation Pane */}
            <section
              className={`${
                mobileShowThread ? "flex" : "hidden lg:flex"
              } flex-col rounded-2xl bg-gc-panel border border-gc-line overflow-hidden min-h-[500px]`}
            >
              {activeThread ? (
                <>
                  {/* Conversation Header */}
                  <div className="px-4 py-3 border-b border-gc-line bg-gc-soft/60 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        aria-label="Kembali ke daftar chat"
                        className="lg:hidden p-1.5 rounded-lg border border-gc-line bg-gc-panel text-gc-ink hover:bg-gc-hover transition"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <div className="w-9 h-9 rounded-full bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                        <User size={16} />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-gc-ink truncate">
                          {activeThread.memberName}
                        </h2>
                        <p className="text-[11px] text-gc-muted font-mono truncate">
                          Thread privat · {activeThread.messages.length} pesan
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-gc-prepay-fill border border-gc-prepay/30 text-gc-prepay text-[10px] font-bold uppercase tracking-wider shrink-0">
                      Privat 1-on-1
                    </span>
                  </div>

                  {/* Message Bubbles */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gc-bg/40">
                    {activeThread.messages.map((msg) => {
                      const isOp = msg.sender_role === "operator";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isOp ? "items-end" : "items-start"}`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 px-1">
                            <span className="text-[10px] font-bold text-gc-muted uppercase tracking-wider">
                              {isOp ? `Kasir (${msg.sender_name})` : msg.sender_name}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-gc-muted">
                              {formatDateBadge(msg.created_at)} · {formatTime(msg.created_at)}
                            </span>
                            {isOp && <CheckCheck size={12} className="text-gc-accent" />}
                          </div>
                          <div
                            className={`max-w-[82%] px-3.5 py-2.5 text-xs sm:text-sm font-medium leading-relaxed break-words shadow-xs ${
                              isOp
                                ? "bg-gc-accent text-gc-on-accent rounded-2xl rounded-tr-xs"
                                : "bg-gc-panel border border-gc-line text-gc-ink rounded-2xl rounded-tl-xs"
                            }`}
                          >
                            {msg.message}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={bottomRef} />
                  </div>

                  {/* Quick Replies */}
                  <div className="px-3.5 pt-2.5 pb-1 border-t border-gc-line bg-gc-soft/40 flex items-center gap-1.5 overflow-x-auto">
                    {QUICK_REPLIES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSendReply(undefined, preset)}
                        className="px-2.5 py-1 rounded-full bg-gc-panel hover:bg-gc-hover border border-gc-line text-[11px] font-semibold text-gc-ink whitespace-nowrap transition disabled:opacity-50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {sendError && (
                    <div
                      role="alert"
                      className="px-4 py-1.5 bg-gc-red-soft border-t border-gc-red/30 text-xs text-gc-red font-semibold"
                    >
                      {sendError}
                    </div>
                  )}

                  {/* Reply Input */}
                  <form
                    onSubmit={(e) => handleSendReply(e)}
                    className="p-3 bg-gc-soft/60 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Balas pesan ${activeThread.memberName}...`}
                      aria-label="Tulis balasan ke member"
                      className="flex-1 h-10 bg-gc-panel border border-gc-line rounded-xl px-3.5 text-sm text-gc-ink placeholder:text-gc-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus:border-gc-accent transition"
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || sending}
                      className="h-10 px-4 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 transition active:scale-95 shrink-0"
                    >
                      <Send size={14} />
                      Kirim
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-6 text-xs text-gc-muted">
                  Pilih percakapan di sebelah kiri untuk mulai membalas.
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </PinGuard>
  );
}
