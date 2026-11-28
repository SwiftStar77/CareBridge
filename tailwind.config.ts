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
        terracotta: {
          DEFAULT: "#D95D39",
          dark: "#B84A28",
          light: "#E37757",
        },
        amber: {
          DEFAULT: "#E89B2D",
          dark: "#C67E1B",
          light: "#F0B156",
        },
        cream: {
          DEFAULT: "#FFF9F2",
          dark: "#F4ECE2",
        },
        sand: {
          DEFAULT: "#F6ECE0",
          dark: "#EADCCB",
          light: "#FBF5ED",
        },
        espresso: {
          DEFAULT: "#231815",
          muted: "#5C4942",
          subtle: "#8A756D",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
