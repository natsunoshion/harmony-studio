import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { heroui } from "@heroui/react";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const herouiThemeDir = dirname(require.resolve("@heroui/theme/package.json"));

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    resolve(here, "index.html"),
    resolve(here, "src/**/*.{ts,tsx}"),
    resolve(here, "../../packages/ui/src/**/*.{ts,tsx}"),
    resolve(herouiThemeDir, "dist/**/*.{js,ts,jsx,tsx}"),
  ],
  theme: {
    extend: {
      colors: {
        "bg-0": "var(--bg-0)",
        "bg-1": "var(--bg-1)",
        "bg-2": "var(--bg-2)",
        "bg-3": "var(--bg-3)",
        border: "var(--border)",
        "border-strong": "var(--border-strong)",
        "text-1": "var(--text-1)",
        "text-2": "var(--text-2)",
        "text-3": "var(--text-3)",
        accent: "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "accent-soft": "var(--accent-soft)",
        playhead: "var(--playhead)",
        "fn-T": "var(--fn-T)",
        "fn-S": "var(--fn-S)",
        "fn-D": "var(--fn-D)",
        "fn-secondary": "var(--fn-secondary)",
        "fn-borrowed": "var(--fn-borrowed)",
        "fn-chromatic": "var(--fn-chromatic)",
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          '"PingFang SC"',
          "sans-serif",
        ],
        serif: [
          '"Source Serif 4"',
          '"Iowan Old Style"',
          "Charter",
          "Georgia",
          '"Songti SC"',
          "serif",
        ],
        mono: [
          '"JetBrains Mono"',
          '"SF Mono"',
          "Menlo",
          "ui-monospace",
          "monospace",
        ],
      },
      borderRadius: {
        control: "8px",
        panel: "12px",
        chord: "6px",
      },
      boxShadow: {
        studio: "0 2px 8px rgba(42, 35, 30, 0.06), 0 0 0 1px var(--border)",
        popover: "0 14px 36px rgba(20, 15, 10, 0.24), 0 0 0 1px var(--border-strong)",
        stage: "0 20px 50px rgba(20, 14, 10, 0.34), 0 0 0 1px rgba(255, 245, 235, 0.08)",
      },
    },
  },
  plugins: [
    heroui({
      themes: {
        light: {
          colors: {
            background: "#F4EFE6",
            foreground: "#2A231E",
            content1: "#FCF9F4",
            content2: "#EFE8DC",
            content3: "#E5DBC9",
            divider: "#E3D9C8",
            primary: {
              50: "#FDF4F0",
              100: "#FAE5DC",
              200: "#F4C7B6",
              300: "#ECA287",
              400: "#DF7A58",
              500: "#CC5A36",
              600: "#B54C2A",
              700: "#963C20",
              800: "#78301B",
              900: "#5C2515",
              DEFAULT: "#CC5A36",
              foreground: "#FFFFFF",
            },
            focus: "#CC5A36",
          },
        },
        dark: {
          colors: {
            background: "#1B1816",
            foreground: "#F5EFE6",
            content1: "#231F1C",
            content2: "#2C2723",
            content3: "#37312C",
            divider: "#36302B",
            primary: {
              50: "#3A2018",
              100: "#4D291D",
              200: "#6B3624",
              300: "#8F472E",
              400: "#B85939",
              500: "#E07A58",
              600: "#EC8D6C",
              700: "#F3A78B",
              800: "#F8C3AF",
              900: "#FCE2D7",
              DEFAULT: "#E07A58",
              foreground: "#1B1410",
            },
            focus: "#E07A58",
          },
        },
      },
    }),
  ],
};
