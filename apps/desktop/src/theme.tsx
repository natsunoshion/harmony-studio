import React from "react";
import { create } from "zustand";
import { z } from "zod";
import { ChevronDown, Palette } from "lucide-react";

export const themeSchema = z.enum(["soft", "midnight", "light"]);
export type Theme = z.infer<typeof themeSchema>;

export const palettes = {
  // Warm Charcoal (Claude Dark — 暖炭黑，无刺眼白线)
  soft: {
    "bg-0": "#1B1816",
    "bg-1": "#231F1C",
    "bg-2": "#2C2723",
    "bg-3": "#37312C",
    border: "#36302B",
    "border-strong": "#484039",
    "text-1": "#F5EFE6",
    "text-2": "#C2B6A8",
    "text-3": "#8E8173",
    accent: "#E07A58",
    "accent-hover": "#EC8B6A",
    "accent-soft": "rgba(224, 122, 88, 0.16)",
    playhead: "#F39C7B",
  },
  // Deep Espresso Vinyl (深夜黑胶)
  midnight: {
    "bg-0": "#110F0E",
    "bg-1": "#181513",
    "bg-2": "#211D1A",
    "bg-3": "#2B2622",
    border: "#2B2521",
    "border-strong": "#3E3630",
    "text-1": "#F2ECE3",
    "text-2": "#B4A89A",
    "text-3": "#7C7064",
    accent: "#D96F4B",
    "accent-hover": "#E6805D",
    "accent-soft": "rgba(217, 111, 75, 0.16)",
    playhead: "#F29C7D",
  },
  // Warm Oatmeal & Terracotta (Claude 暖陶燕麦 · 出版级护眼浅色)
  light: {
    "bg-0": "#F4EFE6",
    "bg-1": "#FCF9F4",
    "bg-2": "#EFE8DC",
    "bg-3": "#E5DBC9",
    border: "#E3D9C8",
    "border-strong": "#CFC2AC",
    "text-1": "#2A231E",
    "text-2": "#61554A",
    "text-3": "#918376",
    accent: "#CC5A36",
    "accent-hover": "#B54C2A",
    "accent-soft": "rgba(204, 90, 54, 0.12)",
    playhead: "#CC5A36",
  },
};

function readTheme(): Theme {
  try {
    return themeSchema.parse(
      localStorage.getItem("harmony-ui-theme-v2") ?? "light",
    );
  } catch {
    return "light";
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", theme !== "light");
  document.documentElement.style.colorScheme =
    theme === "light" ? "light" : "dark";
  for (const [name, value] of Object.entries(palettes[theme]))
    document.documentElement.style.setProperty("--" + name, value);
}

const initial = readTheme();
apply(initial);

export const useTheme = create<{
  theme: Theme;
  setTheme: (theme: Theme) => void;
}>((set) => ({
  theme: initial,
  setTheme: (theme) => {
    const value = themeSchema.parse(theme);
    apply(value);
    try {
      localStorage.setItem("harmony-ui-theme-v2", value);
    } catch {}
    set({ theme: value });
  },
}));

export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <label className="theme-picker inline-flex items-center gap-1.5 text-[12px] text-text-2 select-none">
      {!compact && (
        <span className="inline-flex items-center gap-1 text-text-3">
          <Palette className="h-3.5 w-3.5" />
          外观
        </span>
      )}
      <span className="relative inline-flex items-center">
        <select
          aria-label="界面主题"
          value={theme}
          onChange={(e) => setTheme(e.target.value as Theme)}
          className="h-7 appearance-none rounded-lg border border-border bg-bg-1 pl-2.5 pr-7 text-[12px] font-medium text-text-1 transition hover:border-border-strong focus:border-accent focus:outline-none"
        >
          <option value="light">暖陶燕麦（浅色）</option>
          <option value="soft">暖炭黑（深色）</option>
          <option value="midnight">深夜黑胶</option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-text-3" />
      </span>
    </label>
  );
}
