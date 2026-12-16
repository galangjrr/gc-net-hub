"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  MessageSquare, 
  X, 
  Send, 
  Minus, 
  Headphones, 
  ShieldCheck, 
  Check, 
  Sparkles,
  ArrowUp
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { memberFetch } from "@/lib/member-fetch";

export interface ChatMessage {
  id: string;
  member_id?: string;
  sender_id: string;
  sender_name: string;
  sender_role: "member" | "operator";
  message: string;
  created_at: string;
  is_read?: boolean;
}

interface FloatingChatMessengerProps {
  currentUser: {
    id: string;
    name: string;
  };
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export default function FloatingChatMessenger({
  currentUser,
  isOpen: controlledIsOpen,
  onOpenChange
}: FloatingChatMessengerProps) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sendError, setSendError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const setIsOpen = (value: boolean) => {
    if (onOpenChange) {
      onOpenChange(value);
    } else {
      setInternalIsOpen(value);
    }
    if (value) {
      setIsMinimized(false);
      setUnreadCount(0);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Initial fetch messages
  useEffect(() => {
    if (!currentUser?.id) return;

    let isMounted = true;
    const fetchChatHistory = async () => {
      try {
        const res = await memberFetch("/api/chat/messages");
        const json = await res.json();
        if (isMounted && json.success && Array.isArray(json.data)) {
          if (json.data.length > 0) {
            setMessages(json.data);
          } else {
            // Default welcoming message from operator
            setMessages([
              {
                id: "welcome-op-1",
                sender_id: "operator-system",
                sender_name: "Kasir GC-Net",
                sender_role: "operator",
                message: "Halo bro, ada kendala seputar billing, reservasi PC, atau butuh bantuan kasir? Tulis pesan di sini ya.",
                created_at: new Date().toISOString(),
                is_read: true
              }
            ]);
          }
        }
      } catch {
        // Fallback default welcoming message
        if (isMounted && messages.length === 0) {
          setMessages([
            {
              id: "welcome-op-1",
              sender_id: "operator-system",
              sender_name: "Kasir GC-Net",
              sender_role: "operator",
              message: "Halo bro, ada kendala seputar billing, reservasi PC, atau butuh bantuan kasir? Tulis pesan di sini ya.",
              created_at: new Date().toISOString(),
              is_read: true
            }
          ]);
        }
      }
    };

    fetchChatHistory();

    // Supabase Realtime channel subscription (strictly scoped to this member's thread)
    const channel = supabase
      .channel(`public:chat_messages:${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `member_id=eq.${currentUser.id}`
        },
        (payload) => {
          const newMsg = payload.new as ChatMessage;
          if (newMsg.member_id !== currentUser.id) {
            return;
          }
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
          if (!isOpenRef.current && newMsg.sender_role === "operator") {
            setUnreadCount((c) => c + 1);
          }
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      scrollToBottom();
    }
  }, [messages, isOpen, isMinimized]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || loading || !currentUser?.id) return;

    setInputText("");
    const optimisticId = `local-${Date.now()}`;
    const optimisticMessage: ChatMessage = {
      id: optimisticId,
      sender_id: currentUser.id,
      sender_name: currentUser.name || "Member",
      sender_role: "member",
      message: trimmed,
      created_at: new Date().toISOString()
    };

    // Optimistic UI update
    setMessages((prev) => [...prev, optimisticMessage]);

    try {
      setLoading(true);
      setSendError(null);
      const res = await memberFetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender_name: currentUser.name || "Member",
          message: trimmed
        })
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success && json.data) {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === optimisticId ? json.data : msg))
        );
      } else {
        setMessages((prev) => prev.filter((msg) => msg.id !== optimisticId));
        setInputText(trimmed);
        setSendError(json.error || "Gagal mengirim pesan. Pastikan kamu sudah login.");
      }
    } catch {
      setMessages((prev) => prev.filter((msg) => msg.id !== optimisticId));
      setInputText(trimmed);
      setSendError("Koneksi terputus. Pesan gagal terkirim.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* ── FLOATING LAUNCHER BUTTON (Bottom-Right) ── */}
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
              className="group relative flex items-center gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5 rounded-full bg-gc-panel border border-gc-line hover:border-gc-accent text-gc-ink shadow-lg transition-all duration-200 active:scale-95"
              aria-label="Buka Obrolan Kasir"
            >
              {/* Online indicator ping */}
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gc-prepay opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-gc-prepay" />
              </span>

              <div className="flex items-center gap-2">
                <Headphones size={17} className="text-gc-accent group-hover:rotate-12 transition-transform duration-300" />
                <span className="text-xs sm:text-sm font-extrabold tracking-wide uppercase">
                  Chat Kasir
                </span>
              </div>

              {/* Unread Message Pill Badge */}
              {unreadCount > 0 && (
                <span className="ml-1 px-2 py-0.5 rounded-full bg-gc-accent text-gc-on-accent text-[10px] font-mono tabular-nums font-bold animate-bounce">
                  {unreadCount}
                </span>
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── MODAL CHAT DOCK (Desktop: Floating Bottom-Right, Mobile: Bottom Sheet Drawer) ── */}
      <AnimatePresence>
        {isOpen && !isMinimized && (
          <>
            {/* Mobile Backdrop Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-gc-ink/40 dark:bg-gc-bg/75 backdrop-blur-sm z-50 sm:hidden"
            />

            {/* Chat Container */}
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.95 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="fixed inset-x-0 bottom-0 top-16 sm:inset-auto sm:bottom-6 sm:right-6 z-50 sm:w-[380px] sm:h-[500px] flex flex-col bg-gc-panel border border-gc-line rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden"
            >
              {/* Header Chat: Status Operator & Action Buttons */}
              <div className="flex items-center justify-between px-4 py-3.5 sm:px-4 sm:py-3 border-b border-gc-line bg-gc-soft">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-9 h-9 rounded-full bg-gc-panel border border-gc-line flex items-center justify-center text-gc-accent shadow-xs">
                      <Headphones size={18} />
                    </div>
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-gc-prepay ring-2 ring-gc-soft" />
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-extrabold text-gc-ink uppercase tracking-wide">
                        Operator Kasir
                      </h4>
                      <span className="text-[10px] font-mono font-bold text-gc-prepay px-1.5 py-0.5 rounded bg-gc-prepay-fill border border-gc-prepay/30">
                        Online
                      </span>
                    </div>
                    <p className="text-[11px] text-gc-muted font-medium">
                      Bantuan Langsung GC-Net Warnet
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {/* Minimize Button */}
                  <button
                    type="button"
                    onClick={() => setIsMinimized(true)}
                    className="p-1.5 rounded-lg text-gc-muted hover:text-gc-ink hover:bg-gc-hover transition"
                    title="Kecilkan Chat"
                    aria-label="Kecilkan Chat"
                  >
                    <Minus size={16} />
                  </button>

                  {/* Close Button */}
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

              {/* Body: Scrollable Message Bubbles */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3 scroll-smooth bg-gc-bg/40">
                {messages.map((msg) => {
                  const isUser = msg.sender_role === "member";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[10px] font-bold text-gc-muted uppercase tracking-wider">
                          {isUser ? "Anda" : msg.sender_name}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-gc-muted font-medium">
                          {new Date(msg.created_at).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </span>
                      </div>

                      <div
                        className={`max-w-[85%] px-3.5 py-2.5 text-xs sm:text-sm font-medium leading-relaxed break-words shadow-xs ${
                          isUser
                            ? "bg-gc-accent text-gc-on-accent rounded-2xl rounded-tr-xs"
                            : "bg-gc-panel border border-gc-line text-gc-ink rounded-2xl rounded-tl-xs"
                        }`}
                      >
                        {msg.message}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Inline Send Error */}
              {sendError && (
                <div role="alert" className="px-3 py-1.5 bg-gc-red-soft border-t border-gc-red/30 text-xs text-gc-red font-semibold">
                  {sendError}
                </div>
              )}

              {/* Footer: Input Form */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-gc-line bg-gc-soft flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Tulis pesan ke kasir..."
                  aria-label="Tulis pesan ke kasir"
                  className="flex-1 bg-gc-panel border border-gc-line rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-gc-ink placeholder:text-gc-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-marka focus:border-gc-accent transition"
                />

                <button
                  type="submit"
                  disabled={!inputText.trim() || loading}
                  className="p-2.5 rounded-xl bg-gc-accent hover:bg-gc-accent-hover text-gc-on-accent font-bold disabled:opacity-35 disabled:pointer-events-none transition active:scale-95 shrink-0"
                  aria-label="Kirim Pesan"
                >
                  <ArrowUp size={18} />
                </button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
