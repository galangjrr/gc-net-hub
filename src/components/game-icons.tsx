"use client";

import { motion } from "motion/react";
import { useState, useEffect } from "react";

export default function GameIcons({ isMobile }: { isMobile: boolean }) {
  const [pingPong, setPingPong] = useState(false);

  useEffect(() => {
    if (!isMobile) return;
    const interval = setInterval(() => setPingPong(p => !p), 1800);
    return () => clearInterval(interval);
  }, [isMobile]);

  const games = [
    {
      name: "Roblox",
      iconNode: (active: boolean) => (
        <svg viewBox="0 0 120 120" className={`w-7 h-7 md:w-8 md:h-8 transition-all duration-500 relative z-10 ${active ? 'opacity-100 fill-[#00A2FF]' : 'opacity-75 md:group-hover:opacity-100 fill-gc-ink md:group-hover:fill-[#00A2FF]'}`}>
          <path className={`transition-transform duration-500 ${active ? 'translate-x-0 translate-y-0' : '-translate-x-[10px] -translate-y-[10px] md:group-hover:translate-x-0 md:group-hover:translate-y-0'}`} d="M25.5,0L120,25.3l-10.2,38.2L53.4,48.4l-2.9,10.8L12.4,49L25.5,0z" />
          <path className={`transition-transform duration-500 ${active ? 'translate-x-0 translate-y-0' : 'translate-x-[10px] translate-y-[10px] md:group-hover:translate-x-0 md:group-hover:translate-y-0'}`} d="M94.6,119.9L0.1,94.6l10.2-38.2l56.3,15.1l2.9-10.8l38.2,10.2L94.6,119.9z" />
        </svg>
      )
    },
    {
      name: "Point Blank",
      iconNode: (active: boolean) => (
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <img
            src="/logo/PB.svg"
            alt="Point Blank"
            className={`w-10 h-10 md:w-12 md:h-12 object-contain transition-all duration-500 dark:invert ${
              active ? 'opacity-100 scale-105' : 'opacity-75 md:group-hover:opacity-100 md:group-hover:scale-105'
            }`}
          />
          <div className={`absolute bottom-2 w-7 h-[2px] rounded-full transition-all duration-500 z-20 ${
            active ? 'bg-gc-accent scale-x-125' : 'bg-gc-line md:group-hover:bg-gc-accent md:group-hover:scale-x-125'
          }`} />
        </div>
      )
    },
    {
      name: "Valorant",
      iconNode: (active: boolean) => (
        <svg viewBox="243 4 515 423" className={`w-7 h-7 md:w-8 md:h-8 transition-all duration-500 relative z-10 ${active ? 'opacity-100 fill-[#FF4655]' : 'opacity-75 md:group-hover:opacity-100 fill-gc-ink md:group-hover:fill-[#FF4655]'}`}>
          <path className={`transition-transform duration-500 ${active ? 'translate-x-0 translate-y-0' : '-translate-x-[24px] -translate-y-[24px] md:group-hover:translate-x-0 md:group-hover:translate-y-0'}`} d="M 245.44 4.65 C 248.61 2.76 250.63 6.58 252.34 8.59 C 362.37 146.24 472.53 283.79 582.55 421.44 C 584.81 423.40 583.10 427.59 580.05 427.14 C 527.37 427.20 474.68 427.16 422.00 427.16 C 417.78 427.21 413.74 425.11 411.15 421.82 C 356.49 353.53 301.86 285.21 247.20 216.91 C 244.88 214.15 243.68 210.58 243.83 206.99 C 243.83 141.01 243.85 75.02 243.81 9.04 C 243.84 7.48 243.78 5.46 245.44 4.65 Z" />
          <path className={`transition-transform duration-500 ${active ? 'translate-x-0 translate-y-0' : 'translate-x-[24px] translate-y-[24px] md:group-hover:translate-x-0 md:group-hover:translate-y-0'}`} d="M 754.32 4.33 C 756.57 3.48 759.05 5.56 758.72 7.92 C 758.80 73.93 758.71 139.94 758.76 205.95 C 758.91 209.69 758.09 213.56 755.66 216.50 C 739.05 237.28 722.42 258.05 705.81 278.82 C 703.04 282.42 698.51 284.41 693.98 284.18 C 641.65 284.13 589.31 284.21 536.98 284.14 C 533.89 284.62 532.13 280.45 534.41 278.44 C 606.98 187.65 679.61 96.89 752.22 6.12 C 752.77 5.34 753.47 4.74 754.32 4.33 Z" />
        </svg>
      )
    }
  ];

  return (
    <>
      {games.map((game, i) => (
        <motion.div
          key={game.name}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.08, type: "spring", stiffness: 300, damping: 24 }}
          className="group flex flex-col items-center gap-2.5 w-20 md:w-24"
        >
          <div className={`relative w-16 h-16 md:w-18 md:h-18 rounded-2xl bg-gc-panel border border-gc-line shadow-xs flex items-center justify-center transition-all duration-300 ease-out overflow-hidden md:group-hover:border-gc-accent md:group-hover:-translate-y-1.5 ${
            pingPong && isMobile ? 'border-gc-accent -translate-y-1.5' : ''
          }`}>
            {game.iconNode(pingPong && isMobile)}
          </div>
          <span className={`text-xs font-bold tracking-wide text-center transition-colors duration-300 text-gc-muted md:group-hover:text-gc-accent ${
            pingPong && isMobile ? 'text-gc-accent' : ''
          }`}>
            {game.name}
          </span>
        </motion.div>
      ))}
    </>
  );
}
