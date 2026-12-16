import type { Metadata, Viewport } from "next";
import { Nunito, Geist } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/sidebar";
import GlobalChatDock from "@/components/chat/GlobalChatDock";

import PinGuard from "@/components/PinGuard";
import AuthButton from "@/components/auth-button";

const nunito = Nunito({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const geistNum = Geist({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eeeff4" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1b26" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: {
    default: "GC Net Hub",
    template: "%s | GC Net Hub",
  },
  description: "Warnet Murah Tapi Gak Murahan! Spek PC Oke, harga mulai 4000/jam. Booking langsung dari web.",
  icons: {
    icon: "/gcnet/brand/logo-mark.svg",
  },
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('gcnet-theme');if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        className={`${nunito.variable} ${geistNum.variable} antialiased min-h-[100dvh] flex flex-col md:flex-row bg-gc-bg text-gc-ink transition-colors duration-200`}
        suppressHydrationWarning
      >
        <AuthButton />
        <Sidebar />
        <GlobalChatDock />
        <div className="flex-1 flex flex-col min-h-[100dvh] overflow-x-hidden">
          <main className="flex-1">
            <PinGuard>{children}</PinGuard>
          </main>
        </div>
      </body>
    </html>
  );
}
