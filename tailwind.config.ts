import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        sidebar: "var(--bg-sidebar)",
        surface: "var(--bg-surface)",
        card: "var(--bg-card)",
        hover: "var(--bg-hover)",
        ink: {
          DEFAULT: "var(--ink-primary)",
          secondary: "var(--ink-secondary)",
          muted: "var(--ink-muted)",
        },
        hairline: "var(--border-hairline)",
        hard: "var(--border-hard)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          ink: "var(--accent-ink)",
          soft: "var(--accent-soft)",
        },
        status: {
          ok: "var(--status-ok)",
          "ok-soft": "var(--status-ok-soft)",
          warn: "var(--status-warn)",
          "warn-soft": "var(--status-warn-soft)",
          err: "var(--status-err)",
          "err-soft": "var(--status-err-soft)",
        },
        term: {
          bg: "var(--term-bg)",
          border: "var(--term-border)",
          ink: "var(--term-ink)",
          muted: "var(--term-muted)",
          ok: "var(--term-ok)",
          warn: "var(--term-warn)",
          err: "var(--term-err)",
        },
      },
      fontFamily: {
        display: ["Archivo", "sans-serif"],
        sans: ["IBM Plex Sans", "sans-serif"],
        mono: ["IBM Plex Mono", "monospace"],
      },
      borderRadius: {
        none: "0px",
        sm: "1px",
        DEFAULT: "2px",
        md: "2px",
      },
    },
  },
  plugins: [],
};

export default config;
