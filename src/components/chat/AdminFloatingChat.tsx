"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  MessageSquare,
  X,
  Minus,
  ChevronLeft,
  User,
  ArrowUp,
  CheckCheck,
  Maximize2,
} from "lucide-react";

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
  "Siap bro, sebentar ya.",
  "PC sudah siap, silakan masuk.",
  "Pembayaran sudah kami terima.",
];

function formatTime(iso: string): string {
  try {
    return new Date(iso)
      .toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
      .replace(".", ":");
  } catch {
    return "";
  }
}

export default function AdminFloatingChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadBadge, setUnreadBadge] = useState(0);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const fetchUnreadOnly = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/messages?unread_only=1", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (typeof json?.unread === "number") {
          setUnreadBadge(json.unread);
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const fetchAllMessages = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/chat/messages", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setMessages(json.data);
          const unread = json.data.filter(
            (m: ChatMessage) => m.sender_role === "member" && !m.is_read
          ).length;
          setUnreadBadge(unread);
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const markThreadRead = useCallback(async (memberId: string) => {
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.member_id === memberId && m.sender_role === "member"
          ? { ...m, is_read: true }
          : m
      );
      setUnreadBadge(next.filter((m) => m.sender_role === "member" && !m.is_read).length);
      return next;
    });
    try {
      await fetch("/api/chat/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member_id: memberId }),
      });
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      fetchAllMessages(false);
      const id = setInterval(() => {
        if (!document.hidden) fetchAllMessages(true);
      }, 5000);
      return () => clearInterval(id);
    }
    fetchUnreadOnly();
    const id = setInterval(() => {
      if (!document.hidden) fetchUnreadOnly();
    }, 10000);
    return () => clearInterval(id);
  }, [isOpen, isMinimized, fetchAllMessages, fetchUnreadOnly]);

  const threads = useMemo<ThreadSummary[]>(() => {
    const map = new Map<string, ChatMessage[]>();
    for (const msg of messages) {
      const ownerId = msg.member_id || (msg.sender_role === "member" ? msg.sender_id : "");
      if (!ownerId) continue;
      const list = map.get(ownerId) || [];
      list.push(msg);
      map.set(ownerId, list);
    }

    const result: ThreadSummary[] = [];
    for (const [memberId, listMsgs] of map.entries()) {
      const sorted = [...listMsgs].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      const memberMsg = [...sorted].reverse().find((m) => m.sender_role === "member");
      const lastMessage = sorted[sorted.length - 1];
      const unreadCount = sorted.filter((m) => m.sender_role === "member" && !m.is_read).length;
      result.push({
        memberId,
        memberName: memberMsg?.sender_name || `Member ${memberId.slice(0, 6)}`,
        messages: sorted,
        lastMessage,
        unreadCount,
      });
    }

    return result.sort(
      (a, b) =>
        new Date(b.lastMessage.created_at).getTime() -
        new Date(a.lastMessage.created_at).getTime()
    );
  }, [messages]);

  const activeThread = useMemo(
    () => threads.find((t) => t.memberId === selectedMemberId) || null,
    [threads, selectedMemberId]
  );

  useEffect(() => {
    if (isOpen && !isMinimized && activeThread && activeThread.unreadCount > 0) {
      markThreadRead(activeThread.memberId);
    }
  }, [isOpen, isMinimized, activeThread, markThreadRead]);

  useEffect(() => {
    if (isOpen && !isMinimized && activeThread) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, isMinimized, activeThread?.messages.length, activeThread?.memberId]);

  const handleSend = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const content = (preset ?? replyText).trim();
    if (!content || sending || !activeThread) return;

    if (!preset) setReplyText("");
    setSending(true);
    setSendError(null);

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
    <>
      {/* Floating Bottom-Right Launcher */}
      <AnimatePresence>
        {(!isOpen || isMinimized) && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40"
          >
            <button
              type="button"
              onClick={() => {
                setIsOpen(true);
                setIsMinimized(false);
              }}
              aria-label="Buka Inbox Chat Member"
              className="group relative flex items-center gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5 rounded-full bg-gc-panel border border-gc-line hover:border-gc-accent text-gc-ink shadow-lg transition-all duration-200 active:scale-95"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gc-prepay opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-gc-prepay" />
              </span>

              <div className="flex items-center gap-2">
                <MessageSquare size={17} className="text-gc-accent" />
                <span className="text-xs sm:text-sm font-extrabold tracking-wide uppercase">
                  Chat Member
                </span>
              </div>

              {unreadBadge > 0 && (
                <span className="ml-0.5 px-2 py-0.5 rounded-full bg-gc-red text-white text-[10px] font-mono tabular-nums font-bold">
                  {unreadBadge}
                </span>
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Facebook-style Floating Chat Dock */}
      <AnimatePresence>
        {isOpen && !isMinimized && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-gc-ink/40 dark:bg-gc-bg/75 backdrop-blur-sm z-50 sm:hidden"
            />

            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.95 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="fixed inset-x-0 bottom-0 top-16 sm:inset-auto sm:bottom-6 sm:right-6 z-50 sm:w-[390px] sm:h-[520px] flex flex-col bg-gc-panel border border-gc-line rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden"
            >
              {/* Dock Header */}
              <div className="flex items-center justify-between px-3.5 py-3 border-b border-gc-line bg-gc-soft">
                <div className="flex items-center gap-2 min-w-0">
                  {activeThread ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMemberId(null);
                        setSendError(null);
                      }}
                      aria-label="Kembali ke daftar chat"
                      className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition shrink-0"
                    >
                      <ChevronLeft size={17} />
                    </button>
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0">
                      <MessageSquare size={15} />
                    </div>
                  )}

                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-extrabold text-gc-ink truncate uppercase tracking-wide">
                      {activeThread ? activeThread.memberName : "Chat Member"}
                    </h4>
                    <p className="text-[11px] text-gc-muted truncate">
                      {activeThread
                        ? "Balasan privat langsung ke HP member"
                        : `${threads.length} percakapan aktif`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Link
                    href="/admin/chat"
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition"
                    title="Buka halaman penuh"
                    aria-label="Buka halaman penuh"
                  >
                    <Maximize2 size={14} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsMinimized(true)}
                    className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition"
                    title="Kecilkan Chat"
                    aria-label="Kecilkan Chat"
                  >
                    <Minus size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition"
                    title="Tutup Chat"
                    aria-label="Tutup Chat"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Body: Thread List OR Active Conversation */}
              {!activeThread ? (
                <div className="flex-1 overflow-y-auto divide-y divide-gc-line/60 bg-gc-bg/30">
                  {loading && threads.length === 0 ? (
                    <div className="p-4 space-y-2.5">
                      {[1, 2, 3].map((n) => (
                        <div key={n} className="h-14 rounded-xl bg-gc-soft/80 animate-pulse" />
                      ))}
                    </div>
                  ) : threads.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center">
                      <MessageSquare size={22} className="text-gc-muted mb-2 opacity-50" />
                      <p className="text-xs font-bold text-gc-ink">Belum ada pesan member</p>
                      <p className="text-[11px] text-gc-muted mt-0.5">
                        Pesan dari member otomatis muncul di sini.
                      </p>
                    </div>
                  ) : (
                    threads.map((thread) => (
                      <button
                        key={thread.memberId}
                        type="button"
                        onClick={() => {
                          setSelectedMemberId(thread.memberId);
                          setSendError(null);
                        }}
                        className="w-full text-left px-3.5 py-3 hover:bg-gc-hover/70 transition flex items-start gap-3"
                      >
                        <div className="w-9 h-9 rounded-full bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shrink-0 mt-0.5">
                          <User size={15} />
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
                              <span className="px-1.5 py-0.5 rounded-full bg-gc-red text-white text-[10px] font-mono font-bold tabular-nums shrink-0">
                                {thread.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <>
                  <div className="flex-1 p-3.5 overflow-y-auto space-y-3 bg-gc-bg/40">
                    {activeThread.messages.map((msg) => {
                      const isOp = msg.sender_role === "operator";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isOp ? "items-end" : "items-start"}`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 px-1">
                            <span className="text-[10px] font-bold text-gc-muted uppercase tracking-wider">
                              {isOp ? "Kasir" : msg.sender_name}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-gc-muted">
                              {formatTime(msg.created_at)}
                            </span>
                            {isOp && <CheckCheck size={11} className="text-gc-accent" />}
                          </div>
                          <div
                            className={`max-w-[85%] px-3 py-2 text-xs sm:text-sm font-medium leading-relaxed break-words shadow-xs ${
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

                  {/* Quick Reply Chips */}
                  <div className="px-3 pt-2 pb-1 border-t border-gc-line bg-gc-soft/40 flex items-center gap-1.5 overflow-x-auto">
                    {QUICK_REPLIES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSend(undefined, preset)}
                        className="px-2.5 py-1 rounded-full bg-gc-panel hover:bg-gc-hover border border-gc-line text-[11px] font-semibold text-gc-ink whitespace-nowrap transition disabled:opacity-50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {sendError && (
                    <div
                      role="alert"
                      className="px-3 py-1.5 bg-gc-red-soft border-t border-gc-red/30 text-xs text-gc-red font-semibold"
                    >
                      {sendError}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => handleSend(e)}
                    className="p-3 border-t border-gc-line bg-gc-soft flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Balas ${activeThread.memberName}...`}
                      aria-label="Tulis balasan ke member"
                      className="flex-1 bg-gc-panel border border-gc-line rounded-xl px-3.5 py-2 text-sm text-gc-ink placeholder:text-gc-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus:border-gc-accent transition"
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || sending}
                      aria-label="Kirim balasan"
                      className="p-2.5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold disabled:opacity-35 disabled:pointer-events-none transition active:scale-95 shrink-0"
                    >
                      <ArrowUp size={18} />
                    </button>
                  </form>
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
