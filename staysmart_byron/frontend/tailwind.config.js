import colors from "tailwindcss/colors";

/** @type {import('tailwindcss').Config} */
// Design tokens for StaySmart Byron.
// Forest-green structure, coral accent, white cards on a cool light canvas.
// Strict light mode is enforced in CSS.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Structural
        forest: { 50: "#F0F7F4", 100: "#DCEBE4", 700: "#2A6A52", 800: "#1B4D3E", 900: "#14432A" },
        canvas: "#F8FAFC",
        card: "#FFFFFF",
        line: "#E2E8F0",
        // Hospitality accent. "ink" is the darker tone used for coral TEXT on white (WCAG AA).
        coral: { DEFAULT: "#FF5A5F", dark: "#E04A4F", ink: "#C2363C" },
        blush: "#FFF1F2",
        coralborder: "#FECDD3",
        // Text + chart contrast
        ink: "#0F172A",
        muted: "#475569",
        // Brand teal and amber, with the full shade scale kept so tints like teal-100 / amber-100 exist.
        teal: { ...colors.teal, DEFAULT: "#0D9488" },
        amber: { ...colors.amber, DEFAULT: "#D97706" },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,.04)",
        pop: "0 8px 24px rgba(15,23,42,.10)",
        glass: "0 12px 40px rgba(0,0,0,.30)",
      },
      screens: {
        // Wide data tables only fit beside the 256px sidebar from about 1400px.
        wide: "1400px",
      },
      keyframes: {
        fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } },
        slideUp: { from: { opacity: 0, transform: "translateY(12px)" }, to: { opacity: 1, transform: "none" } },
        toastIn: { from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "none" } },
        indeterminate: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(350%)" } },
      },
      animation: {
        fadeIn: "fadeIn .15s ease-out",
        slideUp: "slideUp .18s ease-out",
        toastIn: "toastIn .18s ease-out",
        indeterminate: "indeterminate 1.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
