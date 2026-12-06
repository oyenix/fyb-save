// File: frontend/tailwind.config.ts
// FYBSave look: Art Deco "Gatsby" glamour for the Final Year Bash.
// Midnight emerald, champagne-gold foil, jade accents, Cinzel capitals.
import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#F3E9D2", soft: "#E7DAB9" },   // cream text
        paper: "#081415",                              // midnight page
        card: "#0F2220",                               // emerald-black panels
        line: "#2F3B2D",                               // dim gold-green rules
        muted: "#A9A08A",
        brand: { DEFAULT: "#D4AF37", dark: "#E6C766", tint: "#1C2818" }, // gold
        gold: { DEFAULT: "#E8C873", dark: "#EBCF83", tint: "#272215" },  // champagne
        jade: { DEFAULT: "#3FB58F", tint: "#123029" },                    // pots
        grape: { DEFAULT: "#D4AF37", tint: "#1C2818" },
        danger: "#E2725B",
        warn: "#E8C873",
      },
      fontFamily: {
        display: ["Cinzel", "Georgia", "serif"],
        sans: ["Jost", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 0 0 1px rgba(212,175,55,.06), 0 20px 40px -24px rgba(0,0,0,.8)",
        lift: "0 0 0 1px rgba(212,175,55,.18), 0 26px 50px -22px rgba(0,0,0,.9), 0 0 40px -18px rgba(212,175,55,.35)",
        pop: "0 8px 22px -8px rgba(212,175,55,.55)",
      },
      maxWidth: { content: "1140px" },
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        pop: { from: { opacity: "0", transform: "scale(.97)" }, to: { opacity: "1", transform: "none" } },
        sheetUp: { from: { transform: "translateY(100%)" }, to: { transform: "none" } },
        shimmer: { from: { backgroundPosition: "0% 50%" }, to: { backgroundPosition: "200% 50%" } },
        sheen: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } },
        spinSlow: { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        fadeIn: "fadeIn .2s ease-out both",
        pop: "pop .18s ease-out both",
        sheetUp: "sheetUp .25s ease-out both",
        shimmer: "shimmer 6s linear infinite",
        sheen: "sheen 2.8s ease-in-out infinite",
        spinSlow: "spinSlow 120s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
