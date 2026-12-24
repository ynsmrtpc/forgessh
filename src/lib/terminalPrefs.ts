import type { ITheme } from "@xterm/xterm";
import { tr } from "./tr";

export type TerminalThemeId = "karbon" | "orman" | "toprak" | "kagit" | "kontrast";

export interface TerminalPalette {
  id: TerminalThemeId;
  label: string;
  theme: ITheme;
}

export const TERMINAL_PALETTES: readonly TerminalPalette[] = [
  {
    id: "karbon",
    get label() { return tr("Karbon"); },
    theme: {
      background: "#161513",
      foreground: "#EBE7DC",
      cursor: "#E8603C",
      cursorAccent: "#161513",
      selectionBackground: "#4A443A",
      black: "#2B2925",
      red: "#E5674B",
      green: "#8DB76B",
      yellow: "#E0AC45",
      blue: "#7AA7CC",
      magenta: "#CF8AA0",
      cyan: "#79B8A9",
      white: "#D8D3C6",
      brightBlack: "#8B8578",
      brightRed: "#F58A70",
      brightGreen: "#ABD189",
      brightYellow: "#F2C76B",
      brightBlue: "#9CC3E3",
      brightMagenta: "#E3A9BB",
      brightCyan: "#9BD3C5",
      brightWhite: "#FBF8F0",
    },
  },
  {
    id: "orman",
    get label() { return tr("Orman"); },
    theme: {
      background: "#272E2B",
      foreground: "#D6CDB4",
      cursor: "#DBBC7F",
      cursorAccent: "#272E2B",
      selectionBackground: "#465048",
      black: "#3A4440",
      red: "#E67E80",
      green: "#A7C080",
      yellow: "#DBBC7F",
      blue: "#7FBBB3",
      magenta: "#D699B6",
      cyan: "#83C092",
      white: "#D3C6AA",
      brightBlack: "#8C978C",
      brightRed: "#F29A9B",
      brightGreen: "#BFD59B",
      brightYellow: "#EBD09B",
      brightBlue: "#9CD0C9",
      brightMagenta: "#E5B3CB",
      brightCyan: "#A0D3AD",
      brightWhite: "#F3EAD3",
    },
  },
  {
    id: "toprak",
    get label() { return tr("Toprak"); },
    theme: {
      background: "#282828",
      foreground: "#EBDBB2",
      cursor: "#FE8019",
      cursorAccent: "#282828",
      selectionBackground: "#504945",
      black: "#3C3836",
      red: "#EA5A4A",
      green: "#B8BB26",
      yellow: "#FABD2F",
      blue: "#83A598",
      magenta: "#D3869B",
      cyan: "#8EC07C",
      white: "#D5C4A1",
      brightBlack: "#A39282",
      brightRed: "#FB7565",
      brightGreen: "#CBCE4B",
      brightYellow: "#FFD25F",
      brightBlue: "#9DBDB1",
      brightMagenta: "#E5A3B5",
      brightCyan: "#A9D598",
      brightWhite: "#FBF1C7",
    },
  },
  {
    id: "kagit",
    get label() { return tr("Kâğıt (açık)"); },
    theme: {
      background: "#FAF9F5",
      foreground: "#24221E",
      cursor: "#D9411E",
      cursorAccent: "#FAF9F5",
      selectionBackground: "#DDD7C7",
      black: "#24221E",
      red: "#B3301A",
      green: "#3E6F2C",
      yellow: "#8A5A00",
      blue: "#2B5F8C",
      magenta: "#93405E",
      cyan: "#1F6B60",
      white: "#6B675D",
      brightBlack: "#736F65",
      brightRed: "#C93C22",
      brightGreen: "#4A7D36",
      brightYellow: "#966406",
      brightBlue: "#346F9F",
      brightMagenta: "#A54D6C",
      brightCyan: "#28786C",
      brightWhite: "#4A473F",
    },
  },
  {
    id: "kontrast",
    get label() { return tr("Yüksek kontrast"); },
    theme: {
      background: "#000000",
      foreground: "#FFFFFF",
      cursor: "#FFD000",
      cursorAccent: "#000000",
      selectionBackground: "#5C5C5C",
      black: "#3A3A3A",
      red: "#FF6B57",
      green: "#6FD66F",
      yellow: "#FFD24A",
      blue: "#74B4F0",
      magenta: "#F296B4",
      cyan: "#6FD6C4",
      white: "#EDEDED",
      brightBlack: "#A8A8A8",
      brightRed: "#FF9484",
      brightGreen: "#98EA98",
      brightYellow: "#FFE180",
      brightBlue: "#A0CEFA",
      brightMagenta: "#F9B9CD",
      brightCyan: "#9DEADC",
      brightWhite: "#FFFFFF",
    },
  },
];

export const TERMINAL_FONT_MIN = 10;
export const TERMINAL_FONT_MAX = 22;

export interface TerminalPrefs {
  themeId: TerminalThemeId;
  fontSize: number;
}

const STORAGE_KEY = "forgessh.terminal";
const DEFAULT_PREFS: TerminalPrefs = { themeId: "karbon", fontSize: 13 };

export function clampFontSize(size: number): number {
  return Math.min(TERMINAL_FONT_MAX, Math.max(TERMINAL_FONT_MIN, size));
}

export function getPalette(id: TerminalThemeId): TerminalPalette {
  return TERMINAL_PALETTES.find((p) => p.id === id) ?? TERMINAL_PALETTES[0];
}

export function loadTerminalPrefs(): TerminalPrefs {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "{}"
    ) as Partial<TerminalPrefs>;
    return {
      themeId: getPalette(stored.themeId ?? DEFAULT_PREFS.themeId).id,
      fontSize:
        typeof stored.fontSize === "number"
          ? clampFontSize(stored.fontSize)
          : DEFAULT_PREFS.fontSize,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveTerminalPrefs(prefs: TerminalPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

/** Sunucudaki dosyalara dokunmadan yalnızca açık oturumun kabuğunu renklendirir. */
export const COLORIZE_SHELL_COMMAND = [
  ` command -v dircolors >/dev/null 2>&1 && eval "$(dircolors -b)"`,
  `alias ls='ls --color=auto' ll='ls -alF --color=auto' grep='grep --color=auto' diff='diff --color=auto'`,
  String.raw`[ -n "$BASH_VERSION" ] && PS1='\[\e[1;32m\]\u@\h\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]\$ '`,
  "clear",
].join("; ");
