"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import FloatingChatMessenger from "@/components/chat/FloatingChatMessenger";
import AdminFloatingChat from "@/components/chat/AdminFloatingChat";

export default function GlobalChatDock() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [memberUser, setMemberUser] = useState<{ id: string; name: string } | null>(null);
  const [memberChatOpen, setMemberChatOpen] = useState(false);

  useEffect(() => {
    let active = true;

    const checkAdmin = async () => {
      try {
        const res = await fetch("/api/auth/verify", { cache: "no-store" });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          setIsAdmin(Boolean(data?.authenticated));
        } else {
          setIsAdmin(false);
        }
      } catch {
        if (active) setIsAdmin(false);
      }
    };

    const syncMember = async (user: any) => {
      if (!active) return;
      if (!user?.id) {
        setMemberUser(null);
        return;
      }
      let displayName =
        user.user_metadata?.username ||
        user.user_metadata?.full_name ||
        user.email?.split("@")[0] ||
        "Member";
      try {
        const { data } = await supabase
          .from("members")
          .select("username")
          .eq("id", user.id)
          .maybeSingle();
        if (data?.username) displayName = data.username;
      } catch {
        // keep fallback displayName
      }
      if (active) {
        setMemberUser({ id: user.id, name: displayName });
      }
    };

    checkAdmin();

    supabase.auth.getSession().then(({ data: { session } }) => {
      syncMember(session?.user || null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      syncMember(session?.user || null);
    });

    const onOpenMemberChat = () => setMemberChatOpen(true);
    window.addEventListener("gc-open-member-chat", onOpenMemberChat);

    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("gc-open-member-chat", onOpenMemberChat);
    };
  }, [pathname]);

  if (pathname === "/login") return null;

  if (isAdmin) {
    if (pathname === "/admin/chat") return null;
    return <AdminFloatingChat />;
  }

  if (memberUser) {
    return (
      <FloatingChatMessenger
        currentUser={memberUser}
        isOpen={memberChatOpen}
        onOpenChange={setMemberChatOpen}
      />
    );
  }

  return null;
}
