import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0A0A0A", 900: "#111111", 800: "#1A1A1A", 700: "#262626", 600: "#3A3A3A" },
        brand: { DEFAULT: "#F97316", 50: "#FFF4EA", 100: "#FFE4CC", 500: "#F97316", 600: "#EA6A0A", 700: "#C2570A" },
        mist: { DEFAULT: "#F3F4F6", 100: "#F3F4F6", 200: "#E5E7EB", 300: "#D1D5DB", 500: "#6B7280" },
      },
      fontFamily: { sans: ["var(--font-inter)", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};

export default config;
