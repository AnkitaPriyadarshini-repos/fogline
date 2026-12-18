import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F4F6F9",
        surface: "#FFFFFF",
        hairline: "#E2E8F0",
        midnight: "#0B1220",
        ink: "#0F172A",
        muted: "#475569",
        safe: "#059669",
        watch: "#D97706",
        crimson: "#DC2626",
        indigoPulse: "#4F46E5",
        awsAmber: "#F59E0B",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Inter", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(15, 23, 42, 0.06)",
        "card-hover": "0 8px 24px -6px rgba(15, 23, 42, 0.10)",
      },
    },
  },
  plugins: [],
};

export default config;
