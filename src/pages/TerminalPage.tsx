import { PageHeader } from "../components/layout/PageHeader";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  ShieldIcon,
  Tag,
  TerminalIcon,
} from "../components/ui";
import {
  ipcAnalyzeLogs,
  ipcListenPtyOutput,
  ipcPtyClose,
  ipcPtyOpen,
  ipcPtyResize,
  ipcPtyWrite,
  isTauriRuntime,
} from "../lib/ipc";
import {
  LINUX_QUICK_COMMANDS,
  TERMUX_QUICK_COMMANDS,
  isTermuxServer,
} from "../lib/platform";
import {
  COLORIZE_SHELL_COMMAND,
  TERMINAL_FONT_MAX,
  TERMINAL_FONT_MIN,
  TERMINAL_PALETTES,
  clampFontSize,
  getPalette,
  loadTerminalPrefs,
  saveTerminalPrefs,
  type TerminalPrefs,
  type TerminalThemeId,
} from "../lib/terminalPrefs";
import type {
  AiDoctorDiagnosis,
  ServerInventory,
  ServerProfile,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { tr, trBackend } from "../lib/tr";

type ConnectionStatus = "disconnected" | "connecting" | "connected" | "error";
type DoctorProviderId = "local" | "ollama" | "lmstudio" | "openai";

interface ProviderPreset {
  id: DoctorProviderId;
  label: string;
  defaultEndpoint: string;
  defaultModel: string;
  requiresRemoteFields: boolean;
}

const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: "local",
    get label() { return tr("Yerel Kural Motoru (Çevrimdışı)"); },
    defaultEndpoint: "yerel://kural-motoru",
    defaultModel: "forgessh-rules-v1",
    requiresRemoteFields: false,
  },
  {
    id: "ollama",
    get label() { return tr("Ollama (Yerel)"); },
    defaultEndpoint: "http://127.0.0.1:11434",
    defaultModel: "qwen2.5-coder:7b",
    requiresRemoteFields: true,
  },
  {
    id: "lmstudio",
    get label() { return tr("LM Studio (Yerel)"); },
    defaultEndpoint: "http://127.0.0.1:1234/v1",
    defaultModel: "local-model",
    requiresRemoteFields: true,
  },
  {
    id: "openai",
    get label() { return tr("OpenAI Uyumlu API"); },
    defaultEndpoint: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    requiresRemoteFields: true,
  },
] as const;

const ANSI_ESCAPE_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const MAX_CAPTURE_LINES = 50;
const IS_MAC = /mac/i.test(navigator.platform);
const TERMINAL_FONT = '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace';

async function copySelection(term: Terminal): Promise<void> {
  try {
    await navigator.clipboard.writeText(term.getSelection());
  } catch {
    // Pano erişimi kapalıysa seçim ekranda kalır.
  }
}

function stripAnsi(raw: string): string {
  return raw.replace(ANSI_ESCAPE_RE, "").replace(/\r/g, "");
}

function getPromptText(server?: ServerProfile): string {
  const user = server?.username ?? "root";
  const host = server?.name ?? "sunucu";
  return `${user}@${host}:~# `;
}

function formatSimulatorOutput(
  command: string,
  server?: ServerProfile,
  inventory?: ServerInventory
): { lines: string[]; clear?: boolean; exit?: boolean } {
  const trimmed = command.trim();
  if (!trimmed) return { lines: [] };

  if (trimmed === "clear") {
    return { lines: [], clear: true };
  }
  if (trimmed === "exit" || trimmed === "logout") {
    return {
      lines: [tr("[forgessh] Yerel kabuk simülatörü oturumu sonlandırıldı.")],
      exit: true,
    };
  }
  if (trimmed === "help") {
    return {
      lines: [
        tr("Kullanılabilir önizleme komutları:"),
        "  uname -a   free -m   ss -tulpn   docker ps",
        "  uptime     df -h     whoami      hostname",
        "  journalctl -xe       clear       exit",
      ],
    };
  }
  if (trimmed === "whoami") {
    return { lines: [server?.username ?? "root"] };
  }
  if (trimmed === "hostname") {
    return { lines: [server?.name ?? "forgessh-node"] };
  }
  if (trimmed === "pwd") {
    return { lines: ["/root"] };
  }
  if (trimmed === "uname -a") {
    const kernel = inventory?.kernel ?? "6.8.0-45-generic";
    const arch = server?.arch ?? inventory?.arch ?? "x86_64";
    const node = server?.name ?? "forgessh-node";
    return {
      lines: [
        `Linux ${node} ${kernel} #45-Ubuntu SMP PREEMPT_DYNAMIC ${arch} GNU/Linux`,
      ],
    };
  }
  if (trimmed === "free -m") {
    const ramTotal = inventory?.ramTotalMb ?? server?.ramTotalMb ?? 4096;
    const ramUsed = inventory?.ramUsedMb ?? Math.round(ramTotal * 0.34);
    const ramFree = Math.max(0, ramTotal - ramUsed);
    const swapTotal = inventory?.swapTotalMb ?? server?.swapTotalMb ?? 1024;
    const swapUsed = inventory?.swapUsedMb ?? 0;
    const swapFree = Math.max(0, swapTotal - swapUsed);
    return {
      lines: [
        "               total        used        free      shared  buff/cache   available",
        `Mem:           ${String(ramTotal).padStart(5)}       ${String(ramUsed).padStart(5)}       ${String(ramFree).padStart(5)}          18         412       ${String(ramFree + 320).padStart(5)}`,
        `Swap:          ${String(swapTotal).padStart(5)}       ${String(swapUsed).padStart(5)}       ${String(swapFree).padStart(5)}`,
      ],
    };
  }
  if (trimmed === "ss -tulpn") {
    const ports = inventory?.listeningPorts ?? [
      { port: server?.port ?? 22, protocol: "tcp", process: "sshd", bindAddress: "0.0.0.0" },
    ];
    const rows = ports.map(
      (lp) =>
        `${lp.protocol.toUpperCase().padEnd(6)} LISTEN 0      128    ${lp.bindAddress}:${String(lp.port).padEnd(8)} 0.0.0.0:*    users:(("${lp.process}",pid=${1000 + lp.port},fd=3))`
    );
    return {
      lines: [
        "Netid  State  Recv-Q Send-Q Local Address:Port   Peer Address:Port Process",
        ...rows,
      ],
    };
  }
  if (trimmed === "docker ps" || trimmed.startsWith("docker ")) {
    const hasDocker = inventory?.installedSoftware.some(
      (sw) => sw.recipeId === "docker" || sw.name.toLowerCase().includes("docker")
    );
    if (!hasDocker) {
      return {
        lines: [
          "permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock",
          tr("İpucu: Docker kurulu değil veya servis etkin değil (Paket Kataloğundan kurabilirsiniz)."),
        ],
      };
    }
    return {
      lines: [
        "CONTAINER ID   IMAGE                    COMMAND                  STATUS          PORTS                  NAMES",
        "8c31a92d4e10   caddy:2.8-alpine         \"caddy run --config …\"   Up 4 days       0.0.0.0:80->80/tcp     edge-caddy",
      ],
    };
  }
  if (trimmed === "df -h") {
    const used = inventory?.diskUsedGb ?? 14;
    const total = inventory?.diskTotalGb ?? 80;
    const avail = Math.max(1, total - used);
    const pct = Math.min(99, Math.round((used / total) * 100));
    return {
      lines: [
        "Filesystem      Size  Used Avail Use% Mounted on",
        `/dev/vda1        ${total}G   ${used}G   ${avail}G  ${pct}% /`,
      ],
    };
  }
  if (trimmed === "uptime") {
    return {
      lines: [" 18:42:10 up 14 days,  3:19,  1 user,  load average: 0.14, 0.19, 0.17"],
    };
  }
  if (trimmed.startsWith("journalctl")) {
    return {
      lines: [
        `${server?.name ?? "sunucu"} systemd[1]: Started OpenBSD Secure Shell server.`,
        `${server?.name ?? "sunucu"} sshd[1022]: Server listening on 0.0.0.0 port ${server?.port ?? 22}.`,
      ],
    };
  }
  if (trimmed.startsWith("sudo ") || trimmed.startsWith("systemctl ")) {
    return {
      lines: [
        tr("[önizleme] '{0}' komutu yalnızca gerçek Tauri SSH PTY oturumunda çalıştırılır.", trimmed),
      ],
    };
  }

  return {
    lines: [
      tr("bash: {0}: komut bulunamadı (önizleme kabuğu — yardım için 'help' yazın)", trimmed.split(/\s+/)[0]),
    ],
  };
}

function runLocalLogDiagnosis(
  logTail: string,
  serverOs: string,
  providerLabel: string
): AiDoctorDiagnosis {
  const lower = logTail.toLowerCase();
  const isTermuxOs = serverOs.toLowerCase().includes("termux") || serverOs.toLowerCase().includes("android");
  const safetyWarning =
    tr("Önerilen komut asla otomatik çalıştırılmaz. Komutu terminale yazmak için açıkça onaylamanız gerekir.");

  if (!logTail.trim()) {
    return {
      summary: tr("Tanılanacak yeterli terminal veya kurulum satırı bulunamadı."),
      rootCause: tr("{0} oturumu henüz komut çıktısı üretmedi veya günlük tamponu boş.", serverOs),
      suggestedCommand: isTermuxOs ? "uname -a && pkg list-installed | head -n 20" : "uname -a && free -m",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("address already in use") ||
    lower.includes("eaddrinuse") ||
    lower.includes("bind() to")
  ) {
    return {
      summary: tr("Port çakışması nedeniyle servis dinleme soketi açılamadı."),
      rootCause:
        tr("Hedef TCP/UDP portu başka bir aktif süreç tarafından tutuluyor. Aynı porta ikinci servis bağlanamıyor."),
      suggestedCommand: isTermuxOs
        ? "ps -e -o pid,args && sv status $PREFIX/var/service/*"
        : "ss -tulpn | grep -E ':(80|443|5432|6379|8080)'",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("docker.sock") ||
    lower.includes("cannot connect to the docker daemon")
  ) {
    return {
      summary: tr("Docker daemon soketine erişilemedi."),
      rootCause:
        tr("Docker servisi çalışmıyor, henüz kurulmamış veya mevcut kullanıcı docker grubuna dahil değil."),
      suggestedCommand: isTermuxOs
        ? "sv status $PREFIX/var/service/*"
        : "sudo systemctl status docker --no-pager",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("could not get lock") ||
    lower.includes("dpkg was interrupted") ||
    lower.includes("var/lib/apt/lists/lock")
  ) {
    return {
      summary: tr("APT/DPKG paket yöneticisi kilit dosyası meşgul."),
      rootCause: isTermuxOs
        ? tr("Yarım kalan bir pkg/dpkg süreci kilidi tutuyor olabilir.")
        : tr("Arka planda çalışan unattended-upgrades veya yarım kalan bir apt süreci paket kilidini tutuyor."),
      suggestedCommand: isTermuxOs
        ? "ps -e -o pid,args | grep -E 'apt|dpkg|pkg'"
        : "sudo fuser -v /var/lib/dpkg/lock-frontend /var/lib/apt/lists/lock",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("permission denied") ||
    lower.includes("eacces") ||
    lower.includes("are you root")
  ) {
    return {
      summary: tr("Yetki yetersizliği nedeniyle işlem reddedildi."),
      rootCause: isTermuxOs
        ? tr("Android/Termux rootsuz alanda çalışır; /etc veya sistem dizinlerine erişim engellidir. $HOME ve $PREFIX kullanın.")
        : tr("Çalıştırılan komut root veya sudo yetkisi gerektiriyor ya da dosya izinleri kısıtlı."),
      suggestedCommand: isTermuxOs
        ? "whoami && ls -la $PREFIX/etc"
        : "id && sudo -n true && echo 'sudo-hazir'",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("out of memory") ||
    lower.includes("cannot allocate memory") ||
    lower.includes("oom-killer")
  ) {
    return {
      summary: tr("Bellek tükenmesi (OOM) belirtisi tespit edildi."),
      rootCause: tr("{0} üzerinde fiziksel RAM ve swap kapasitesi süreç talebini karşılayamadı.", serverOs),
      suggestedCommand: isTermuxOs
        ? "cat /proc/meminfo | head -n 8"
        : "free -m && dmesg -T | grep -i oom | tail -n 10",
      warning: safetyWarning,
    };
  }

  if (lower.includes("no space left on device") || lower.includes("enospc")) {
    return {
      summary: tr("Disk alanı dolduğu için yazma işlemi başarısız oldu."),
      rootCause:
        tr("Kök dosya sistemi veya /var bölümü %100 doluluğa ulaştı; loglar veya imajlar temizlenmeli."),
      suggestedCommand: isTermuxOs
        ? "df -h $PREFIX && du -sh $PREFIX/var/log/* 2>/dev/null"
        : "df -h && sudo du -sh /var/log/* | sort -hr | head -n 8",
      warning: safetyWarning,
    };
  }

  if (
    lower.includes("failed to start") ||
    lower.includes("exit-code") ||
    lower.includes("err")
  ) {
    return {
      summary: tr("{0} incelemesinde servis veya komut hata kaydı saptandı.", providerLabel),
      rootCause:
        tr("Son satırlarda başarısız çıkış kodu veya servis başlatma uyarısı görülüyor."),
      suggestedCommand: isTermuxOs
        ? "sv status $PREFIX/var/service/* && tail -n 30 $PREFIX/var/log/sv/*/current"
        : "sudo journalctl -xe --no-pager -n 30",
      warning: safetyWarning,
    };
  }

  return {
    summary: tr("{0} son 50 satır günlük incelemesinde kritik hata imzası bulunmadı.", serverOs),
    rootCause:
      tr("Çıktılar olağan sistem akışı içinde görünüyor. İsteğe bağlı olarak kaynak ve port durumu doğrulanabilir."),
    suggestedCommand: isTermuxOs
      ? "uptime && sv status $PREFIX/var/service/*"
      : "uptime && ss -tulpn",
    warning: safetyWarning,
  };
}

export function TerminalPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const installLogs = useAppStore((s) => s.installLogs);
  const terminalLogBuffer = useAppStore((s) => s.terminalLogBuffer);
  const appendTerminalLog = useAppStore((s) => s.appendTerminalLog);
  const connectionEpoch = useAppStore((s) => s.connectionEpoch);

  const server = useMemo(
    () => servers.find((item) => item.id === activeServerId) ?? servers[0],
    [servers, activeServerId]
  );
  const inventory = server ? inventories[server.id] : undefined;
  const isTermux = isTermuxServer(server, inventory);
  const quickCommands = isTermux ? TERMUX_QUICK_COMMANDS : LINUX_QUICK_COMMANDS;

  const terminalHostRef = useRef<HTMLDivElement | null>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const unlistenPtyRef = useRef<(() => void) | null>(null);
  const connectionStatusRef = useRef<ConnectionStatus>("disconnected");
  const serverRef = useRef<ServerProfile | undefined>(server);
  const inventoryRef = useRef<ServerInventory | undefined>(inventory);

  const simInputRef = useRef<string>("");
  const simHistoryRef = useRef<string[]>([]);
  const simHistoryIndexRef = useRef<number>(-1);
  const hasManualLogEditRef = useRef<boolean>(false);

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("disconnected");
  const [prefs, setPrefs] = useState<TerminalPrefs>(loadTerminalPrefs);
  const prefsRef = useRef(prefs);
  const [termSize, setTermSize] = useState({ cols: 0, rows: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchMissed, setSearchMissed] = useState(false);
  const palette = getPalette(prefs.themeId).theme;

  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [doctorOpen, setDoctorOpen] = useState<boolean>(true);
  const [provider, setProvider] = useState<DoctorProviderId>("local");
  const [endpoint, setEndpoint] = useState<string>(
    PROVIDER_PRESETS[0].defaultEndpoint
  );
  const [model, setModel] = useState<string>(PROVIDER_PRESETS[0].defaultModel);
  const [apiKey, setApiKey] = useState<string>("");
  const [logPreview, setLogPreview] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [doctorError, setDoctorError] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<AiDoctorDiagnosis | null>(null);
  const [commandInjectedNotice, setCommandInjectedNotice] = useState<
    string | null
  >(null);

  serverRef.current = server;
  inventoryRef.current = inventory;
  connectionStatusRef.current = connectionStatus;

  const tauriMode = isTauriRuntime();

  const collectLast50Lines = useCallback((): string => {
    const termLines: string[] = [];
    const term = xtermRef.current;
    if (term) {
      const buf = term.buffer.active;
      for (
        let i = buf.length - 1;
        i >= 0 && termLines.length < MAX_CAPTURE_LINES;
        i -= 1
      ) {
        const line = buf.getLine(i)?.translateToString(true) ?? "";
        if (line.trim().length > 0) {
          termLines.unshift(line);
        }
      }
    }

    const { installLogs: latestInstallLogs, terminalLogBuffer: latestTermLogs } =
      useAppStore.getState();

    const storeLines =
      latestInstallLogs.length > 0
        ? latestInstallLogs.map(
            (ev) => `[${ev.level.toUpperCase()}] ${ev.itemName}: ${ev.line}`
          )
        : latestTermLogs;

    const merged = [...storeLines, ...termLines].slice(-MAX_CAPTURE_LINES);
    return merged.join("\n");
  }, []);

  const syncLogPreviewIfAuto = useCallback(() => {
    if (!hasManualLogEditRef.current) {
      setLogPreview(collectLast50Lines());
    }
  }, [collectLast50Lines]);

  const recordOutputChunk = useCallback(
    (chunk: string) => {
      const cleaned = stripAnsi(chunk);
      for (const line of cleaned.split("\n")) {
        const trimmed = line.trimEnd();
        if (trimmed.length > 0) {
          appendTerminalLog(trimmed);
        }
      }
      if (!hasManualLogEditRef.current) {
        setLogPreview(collectLast50Lines());
      }
    },
    [appendTerminalLog, collectLast50Lines]
  );

  const closeActiveSession = useCallback(async () => {
    if (unlistenPtyRef.current) {
      unlistenPtyRef.current();
      unlistenPtyRef.current = null;
    }
    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    if (sid && isTauriRuntime()) {
      try {
        await ipcPtyClose(sid);
      } catch {
        // Oturum kapanışındaki ağ/kanal hatası kullanıcı akışını kilitlemez
      }
    }
    simInputRef.current = "";
    setConnectionStatus("disconnected");
  }, []);

  const connectSession = useCallback(async () => {
    const term = xtermRef.current;
    const targetServer = serverRef.current;
    if (!term || !targetServer) return;

    await closeActiveSession();
    setConnectionError(null);
    setConnectionStatus("connecting");
    fitAddonRef.current?.fit();

    if (isTauriRuntime()) {
      try {
        unlistenPtyRef.current = await ipcListenPtyOutput((payload) => {
          if (payload.sessionId === sessionIdRef.current) {
            term.write(payload.data);
            recordOutputChunk(payload.data);
          }
        });
        const cols = term.cols > 0 ? term.cols : 90;
        const rows = term.rows > 0 ? term.rows : 24;
        const sid = await ipcPtyOpen(targetServer.id, cols, rows);
        sessionIdRef.current = sid;
        setConnectionStatus("connected");
        term.focus();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : tr("PTY oturumu açılamadı.");
        setConnectionStatus("error");
        setConnectionError(message);
        term.writeln(`\r\n[hata] ${message}`);
        syncLogPreviewIfAuto();
      }
      return;
    }

    sessionIdRef.current = `sim-pty-${targetServer.id}`;
    setConnectionStatus("connected");
    simInputRef.current = "";
    term.writeln(
      tr("[forgessh] Yerel kabuk simülatörü bağlandı -> {0}@{1}:{2} ({3})", targetServer.username, targetServer.host, targetServer.port, targetServer.osLabel)
    );
    term.writeln(
      tr("[bilgi] Tauri masaüstü derlemesinde bu kanal gerçek SSH PTY oturumuna bağlanır. Yardım için 'help' yazın.")
    );
    term.write(getPromptText(targetServer));
    syncLogPreviewIfAuto();
    term.focus();
  }, [closeActiveSession, recordOutputChunk, syncLogPreviewIfAuto]);

  const disconnectSession = useCallback(async () => {
    const term = xtermRef.current;
    await closeActiveSession();
    if (term) {
      term.writeln(tr("\r\n[forgessh] Oturum bağlantısı kesildi."));
      syncLogPreviewIfAuto();
    }
  }, [closeActiveSession, syncLogPreviewIfAuto]);

  const executeSimCommand = useCallback(
    (rawCommand: string) => {
      const term = xtermRef.current;
      const targetServer = serverRef.current;
      if (!term) return;

      const trimmed = rawCommand.trim();
      if (trimmed.length > 0) {
        simHistoryRef.current = [trimmed, ...simHistoryRef.current].slice(
          0,
          40
        );
        simHistoryIndexRef.current = -1;
        appendTerminalLog(`${getPromptText(targetServer)}${trimmed}`);
      }

      const result = formatSimulatorOutput(
        trimmed,
        targetServer,
        inventoryRef.current
      );

      if (result.clear) {
        term.clear();
        term.write(getPromptText(targetServer));
        syncLogPreviewIfAuto();
        return;
      }

      for (const line of result.lines) {
        term.writeln(line);
        appendTerminalLog(line);
      }

      if (result.exit) {
        sessionIdRef.current = null;
        setConnectionStatus("disconnected");
      } else {
        term.write(getPromptText(targetServer));
      }
      syncLogPreviewIfAuto();
    },
    [appendTerminalLog, syncLogPreviewIfAuto]
  );

  const sendCommand = useCallback(
    (cmd: string, executeImmediately: boolean) => {
      const term = xtermRef.current;
      if (!term || connectionStatusRef.current !== "connected") return;

      if (isTauriRuntime()) {
        if (!sessionIdRef.current) return;
        const payload = executeImmediately ? `${cmd}\n` : cmd;
        void ipcPtyWrite(sessionIdRef.current, payload);
        term.focus();
        return;
      }

      if (executeImmediately) {
        if (simInputRef.current.length > 0) {
          term.write("\r\n");
          term.write(getPromptText(serverRef.current));
          simInputRef.current = "";
        }
        term.writeln(cmd);
        executeSimCommand(cmd);
        term.focus();
        return;
      }

      // Onaylı komut ekleme: kullanıcının görebilmesi ve Enter ile çalıştırması için satıra yazar
      if (simInputRef.current.length > 0) {
        term.write("\b \b".repeat(simInputRef.current.length));
      }
      simInputRef.current = cmd;
      term.write(cmd);
      term.focus();
    },
    [executeSimCommand]
  );

  useEffect(() => {
    const hostEl = terminalHostRef.current;
    if (!hostEl) return;

    const term = new Terminal({
      cursorBlink: true,
      scrollback: 5000,
      fontFamily: TERMINAL_FONT,
      fontSize: prefsRef.current.fontSize,
      lineHeight: 1.25,
      minimumContrastRatio: 3,
      theme: getPalette(prefsRef.current.themeId).theme,
    });
    const fitAddon = new FitAddon();
    const searchAddon = new SearchAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(searchAddon);
    const sizeDisposable = term.onResize(setTermSize);
    term.open(hostEl);
    fitAddon.fit();
    setTermSize({ cols: term.cols, rows: term.rows });

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;
    searchAddonRef.current = searchAddon;

    // Yazı tipi sonradan yüklenirse hücre genişliği yedek yazı tipine göre kalır.
    let disposed = false;
    void document.fonts.load(`13px ${TERMINAL_FONT}`).then(() => {
      if (disposed) return;
      term.options.fontFamily = "monospace";
      term.options.fontFamily = TERMINAL_FONT;
      fitAddon.fit();
    });

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown" || !event.ctrlKey || event.altKey) return true;
      const key = event.key.toLowerCase();
      // Seçim varken Ctrl+C kopyalar, yokken her zamanki gibi komutu keser.
      if (key === "c" && (event.shiftKey || term.hasSelection())) {
        event.preventDefault();
        if (term.hasSelection()) {
          void copySelection(term);
          term.clearSelection();
        }
        return false;
      }
      if (event.shiftKey && key === "v") return false;
      if (event.shiftKey && key === "f") {
        event.preventDefault();
        setSearchOpen(true);
        return false;
      }
      return true;
    });

    const dataDisposable = term.onData((data) => {
      if (connectionStatusRef.current !== "connected") return;

      if (isTauriRuntime()) {
        if (sessionIdRef.current) {
          void ipcPtyWrite(sessionIdRef.current, data);
        }
        return;
      }

      // Web önizleme kabuk simülatörü klavye işleyicisi
      if (data === "\r") {
        term.write("\r\n");
        const currentCmd = simInputRef.current;
        simInputRef.current = "";
        executeSimCommand(currentCmd);
      } else if (data === "\u007f") {
        if (simInputRef.current.length > 0) {
          simInputRef.current = simInputRef.current.slice(0, -1);
          term.write("\b \b");
        }
      } else if (data === "\u0003") {
        simInputRef.current = "";
        term.write("^C\r\n");
        term.write(getPromptText(serverRef.current));
      } else if (data === "\u000c") {
        term.clear();
        term.write(getPromptText(serverRef.current) + simInputRef.current);
      } else if (data === "\x1b[A") {
        const hist = simHistoryRef.current;
        if (hist.length === 0) return;
        const nextIdx = Math.min(hist.length - 1, simHistoryIndexRef.current + 1);
        simHistoryIndexRef.current = nextIdx;
        const nextCmd = hist[nextIdx];
        if (simInputRef.current.length > 0) {
          term.write("\b \b".repeat(simInputRef.current.length));
        }
        simInputRef.current = nextCmd;
        term.write(nextCmd);
      } else if (data === "\x1b[B") {
        const hist = simHistoryRef.current;
        if (simHistoryIndexRef.current <= 0) {
          simHistoryIndexRef.current = -1;
          if (simInputRef.current.length > 0) {
            term.write("\b \b".repeat(simInputRef.current.length));
          }
          simInputRef.current = "";
          return;
        }
        const nextIdx = simHistoryIndexRef.current - 1;
        simHistoryIndexRef.current = nextIdx;
        const nextCmd = hist[nextIdx] ?? "";
        if (simInputRef.current.length > 0) {
          term.write("\b \b".repeat(simInputRef.current.length));
        }
        simInputRef.current = nextCmd;
        term.write(nextCmd);
      } else if (data >= " " && data !== "\u007f") {
        simInputRef.current += data;
        term.write(data);
      }
    });

    const handleResize = () => {
      fitAddon.fit();
      if (
        isTauriRuntime() &&
        sessionIdRef.current &&
        connectionStatusRef.current === "connected"
      ) {
        void ipcPtyResize(sessionIdRef.current, term.cols, term.rows);
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(hostEl);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
      disposed = true;
      dataDisposable.dispose();
      sizeDisposable.dispose();
      void closeActiveSession();
      term.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
      searchAddonRef.current = null;
    };
  }, [closeActiveSession, executeSimCommand]);

  // Sunucu değiştiğinde veya ilk açılışta PTY oturumunu başlat
  useEffect(() => {
    if (!server?.id || !xtermRef.current) return;
    xtermRef.current.clear();
    void connectSession();
  }, [server?.id, connectionEpoch, connectSession]);

  useEffect(() => {
    prefsRef.current = prefs;
    saveTerminalPrefs(prefs);
    const term = xtermRef.current;
    if (!term) return;
    term.options.theme = getPalette(prefs.themeId).theme;
    term.options.fontSize = prefs.fontSize;
    fitAddonRef.current?.fit();
  }, [prefs]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const changeFontSize = (delta: number) =>
    setPrefs((prev) => ({
      ...prev,
      fontSize: clampFontSize(prev.fontSize + delta),
    }));

  const runSearch = (text: string, direction: "next" | "previous") => {
    const addon = searchAddonRef.current;
    if (!addon) return;
    if (!text) {
      addon.clearDecorations();
      xtermRef.current?.clearSelection();
      setSearchMissed(false);
      return;
    }
    const found =
      direction === "next" ? addon.findNext(text) : addon.findPrevious(text);
    setSearchMissed(!found);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchMissed(false);
    searchAddonRef.current?.clearDecorations();
    xtermRef.current?.focus();
  };

  // Doctor panel açıldığında veya store logları güncellendiğinde otomatik önizlemeyi tazele
  useEffect(() => {
    syncLogPreviewIfAuto();
  }, [syncLogPreviewIfAuto, doctorOpen, installLogs, terminalLogBuffer]);

  // Panel açılıp kapandığında xterm boyutunu yeniden hesapla
  useEffect(() => {
    const timer = setTimeout(() => {
      fitAddonRef.current?.fit();
    }, 30);
    return () => clearTimeout(timer);
  }, [doctorOpen]);

  const handleClearTerminal = () => {
    const term = xtermRef.current;
    if (!term) return;
    term.clear();
    if (!isTauriRuntime() && connectionStatus === "connected") {
      term.write(getPromptText(server));
      simInputRef.current = "";
    }
    term.focus();
  };

  const handleProviderChange = (nextId: DoctorProviderId) => {
    setProvider(nextId);
    const preset =
      PROVIDER_PRESETS.find((item) => item.id === nextId) ??
      PROVIDER_PRESETS[0];
    setEndpoint(preset.defaultEndpoint);
    setModel(preset.defaultModel);
    setDoctorError(null);
  };

  const handleRefreshLogPreview = () => {
    hasManualLogEditRef.current = false;
    setLogPreview(collectLast50Lines());
    setDoctorError(null);
  };

  const handleDiagnose = async () => {
    const payloadLog = logPreview.trim() || collectLast50Lines();
    setIsAnalyzing(true);
    setDoctorError(null);
    setCommandInjectedNotice(null);

    try {
      if (isTauriRuntime()) {
        const result = await ipcAnalyzeLogs({
          provider,
          endpoint: endpoint.trim(),
          model: model.trim(),
          apiKey: apiKey.trim() ? apiKey.trim() : undefined,
          logTail: payloadLog,
          serverOs: server?.osLabel ?? "Ubuntu 24.04 LTS",
        });
        setDiagnosis(result);
      } else {
        const preset =
          PROVIDER_PRESETS.find((p) => p.id === provider) ??
          PROVIDER_PRESETS[0];
        const result = runLocalLogDiagnosis(
          payloadLog,
          server?.osLabel ?? "Ubuntu 24.04 LTS",
          preset.label
        );
        setDiagnosis(result);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tr("Log analizi sırasında beklenmeyen bir hata oluştu.");
      setDoctorError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleInjectApprovedCommand = () => {
    if (!diagnosis?.suggestedCommand) return;
    if (connectionStatus !== "connected") {
      setDoctorError(
        tr("Komutu yazmak için önce aktif bir terminal oturumu bağlayın.")
      );
      return;
    }
    sendCommand(diagnosis.suggestedCommand, false);
    setCommandInjectedNotice(
      tr("Önerilen komut aktif terminal satırına yazıldı. Çalıştırmak için terminalde Enter tuşuna basın.")
    );
  };

  const activePreset =
    PROVIDER_PRESETS.find((p) => p.id === provider) ?? PROVIDER_PRESETS[0];

  const statusTagVariant =
    connectionStatus === "connected"
      ? "ok"
      : connectionStatus === "connecting"
        ? "warn"
        : connectionStatus === "error"
          ? "err"
          : "default";

  const statusLabel =
    connectionStatus === "connected"
      ? tr("PTY bağlı")
      : connectionStatus === "connecting"
        ? tr("Bağlanıyor")
        : connectionStatus === "error"
          ? tr("Bağlantı hatası")
          : tr("Bağlı değil");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader pageId="terminal">
          <Tag variant={statusTagVariant}>{statusLabel}</Tag>
          {!tauriMode && <Tag variant="default">{tr("Web kabuk simülatörü")}</Tag>}
          <Button
            size="sm"
            variant="default"
            onClick={() => setDoctorOpen((prev) => !prev)}
          >
            <ShieldIcon size={13} />
            {doctorOpen ? tr("Hata Doktorunu Gizle") : tr("Hata Doktorunu Aç")}
          </Button>
      </PageHeader>

      {connectionError ? (
        <AlertStrip variant="conflict">
          <AlertIcon size={14} className="shrink-0 text-status-err" />
          <span className="text-[12px] text-ink">{connectionError}</span>
        </AlertStrip>
      ) : null}

      <div
        className={`grid grid-cols-1 gap-4 ${
          doctorOpen ? "xl:grid-cols-[minmax(0,1fr)_410px]" : ""
        }`}
      >
        {/* SOL PANEL: CANLI XTERM.JS PTY TERMİNALİ */}
        <Panel
          className={
            fullscreen
              ? "fixed inset-0 z-40 flex flex-col"
              : "flex min-w-0 flex-col"
          }
        >
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <TerminalIcon size={14} className="text-ink-secondary" />
                <span>{tr("Oturum")}</span>
              </span>
            }
            right={
              server ? (
                <span className="inline-flex items-center gap-2 tabular-mono text-[11px] text-ink-secondary">
                  <Led
                    variant={
                      connectionStatus === "connected"
                        ? "ok"
                        : connectionStatus === "error"
                          ? "err"
                          : "warn"
                    }
                  />
                  {server.username}@{server.host}:{server.port}
                </span>
              ) : null
            }
          />

          {/* Üst Kontrol Şeridi */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-[14px] py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {connectionStatus === "connected" ||
              connectionStatus === "connecting" ? (
                <Button
                  size="sm"
                  onClick={() => void disconnectSession()}
                  disabled={connectionStatus === "connecting"}
                >
                  {tr("Bağlantıyı Kes")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void connectSession()}
                  disabled={!server}
                >
                  {tr("Bağlan")}
                </Button>
              )}
              <Button size="sm" onClick={handleClearTerminal}>
                {tr("Temizle")}
              </Button>
              <Button
                size="sm"
                title="Ctrl+Shift+F"
                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
              >
                {tr("Ara")}
              </Button>
              <Button size="sm" onClick={() => setFullscreen((prev) => !prev)}>
                {fullscreen ? tr("Küçült") : tr("Tam Ekran")}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-sans text-[11.5px] text-ink-muted">
                {tr("Hızlı Teşhis:")}
              </span>
              {tauriMode && (
                <button
                  type="button"
                  disabled={connectionStatus !== "connected"}
                  title={tr("ls, grep ve komut satırını renklendirir. Yalnızca bu oturumda geçerlidir, sunucudaki dosyalar değişmez.")}
                  onClick={() => sendCommand(COLORIZE_SHELL_COMMAND, true)}
                  className="cursor-pointer rounded-[2px] border border-accent bg-card px-2 py-[3px] text-[11.5px] font-semibold text-accent transition-colors enabled:hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {tr("Kabuğu Renklendir")}
                </button>
              )}
              {quickCommands.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  disabled={connectionStatus !== "connected"}
                  onClick={() => sendCommand(item.cmd, true)}
                  className="cursor-pointer rounded-[2px] border border-hairline bg-card px-2 py-[3px] font-mono text-[11px] text-ink-secondary transition-colors enabled:hover:border-hard enabled:hover:bg-hover enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {searchOpen && (
            <form
              className="flex flex-wrap items-center gap-2 border-b border-hairline bg-surface px-[14px] py-2"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(searchText, "next");
              }}
            >
              <input
                ref={searchInputRef}
                type="text"
                value={searchText}
                aria-label={tr("Terminal çıktısında ara")}
                placeholder={tr("Terminal çıktısında ara")}
                spellCheck={false}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  runSearch(e.target.value, "next");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") closeSearch();
                }}
                className="min-w-[200px] flex-1 rounded-[2px] border border-hairline bg-card px-2.5 py-1 font-mono text-[12px] text-ink focus:border-accent focus:outline-none"
              />
              {searchMissed && (
                <span className="text-[12px] text-status-err">{tr("Bulunamadı")}</span>
              )}
              <Button size="sm" onClick={() => runSearch(searchText, "previous")}>
                {tr("Önceki")}
              </Button>
              <Button size="sm" type="submit">
                {tr("Sonraki")}
              </Button>
              <Button size="sm" variant="quiet" onClick={closeSearch}>
                {tr("Kapat")}
              </Button>
            </form>
          )}

          <div
            className="flex min-h-0 flex-1 flex-col"
            style={{ backgroundColor: palette.background }}
          >
            <div
              className={`min-h-0 px-3 pb-1 pt-3 ${
                fullscreen ? "flex-1" : "h-[max(440px,calc(100vh-330px))]"
              }`}
            >
              <div ref={terminalHostRef} className="h-full w-full" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-hairline bg-surface px-[14px] py-1.5 text-[12px] text-ink-secondary">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>{server ? `${server.name} · ${trBackend(server.osLabel)}` : "—"}</span>
              <span className="tabular-mono">
                {termSize.cols}×{termSize.rows}
              </span>
              {!IS_MAC && (
                <span className="text-ink-muted">
                  {tr("Kopyala Ctrl+Shift+C · Yapıştır Ctrl+Shift+V")}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={tr("Yazıyı küçült")}
                  disabled={prefs.fontSize <= TERMINAL_FONT_MIN}
                  onClick={() => changeFontSize(-1)}
                >
                  A−
                </Button>
                <span className="tabular-mono w-6 text-center">
                  {prefs.fontSize}
                </span>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={tr("Yazıyı büyüt")}
                  disabled={prefs.fontSize >= TERMINAL_FONT_MAX}
                  onClick={() => changeFontSize(1)}
                >
                  A+
                </Button>
              </div>
              <span className="flex gap-[3px]" aria-hidden="true">
                {[
                  palette.red,
                  palette.yellow,
                  palette.green,
                  palette.cyan,
                  palette.blue,
                  palette.magenta,
                ].map((color) => (
                  <span
                    key={color}
                    className="h-3 w-2 rounded-[1px]"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </span>
              <select
                value={prefs.themeId}
                aria-label={tr("Terminal renkleri")}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    themeId: e.target.value as TerminalThemeId,
                  }))
                }
                className="rounded-[2px] border border-hairline bg-card px-2 py-1 text-[12px] text-ink focus:border-hard focus:outline-none"
              >
                {TERMINAL_PALETTES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Panel>

        {/* SAĞ PANEL: HATA DOKTORU (OPSİYONEL LLM ENTEGRASYONU) */}
        {doctorOpen ? (
          <Panel className="min-w-0">
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <ShieldIcon size={14} className="text-accent" />
                  <span>{tr("Hata doktoru")}</span>
                </span>
              }
              right={
                <span className="text-[12px] text-ink-secondary">
                  {tr("Komutlar onayınız olmadan çalışmaz")}
                </span>
              }
            />
            <PanelBody className="flex flex-col gap-3">
              {/* Sağlayıcı Seçimi */}
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-sans text-[11.5px] text-ink-muted">
                    {tr("Tanılama Sağlayıcısı")}
                  </span>
                  <select
                    value={provider}
                    onChange={(e) =>
                      handleProviderChange(e.target.value as DoctorProviderId)
                    }
                    className="rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-sans text-[12px] text-ink focus:border-hard focus:outline-none"
                  >
                    {PROVIDER_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>

                {activePreset.requiresRemoteFields ? (
                  <div className="grid grid-cols-1 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-sans text-[11.5px] text-ink-muted">
                        Endpoint
                      </span>
                      <input
                        type="text"
                        value={endpoint}
                        onChange={(e) => setEndpoint(e.target.value)}
                        placeholder="http://127.0.0.1:11434"
                        className="rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-ink focus:border-hard focus:outline-none"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-sans text-[11.5px] text-ink-muted">
                          Model
                        </span>
                        <input
                          type="text"
                          value={model}
                          onChange={(e) => setModel(e.target.value)}
                          placeholder="qwen2.5-coder:7b"
                          className="rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-ink focus:border-hard focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="inline-flex items-center gap-1 font-sans text-[11.5px] text-ink-muted">
                          <LockIcon size={10} />
                          <span>{tr("API Anahtarı (Ops.)")}</span>
                        </span>
                        <input
                          type="password"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={tr("Yalnızca yerel oturum")}
                          className="rounded-[2px] border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-ink focus:border-hard focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-[2px] border border-hairline bg-surface px-2.5 py-2 font-mono text-[11px] text-ink-secondary">
                    {tr("Çevrimdışı kural motoru aktif. Harici API veya internet bağlantısı kullanılmaz.")}
                  </div>
                )}
              </div>

              {/* Son 50 Satır Düzenlenebilir Önizleme */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-sans text-[11.5px] text-ink-muted">
                    {tr("Son 50 Satır Günlük (Düzenlenebilir)")}
                  </span>
                  <button
                    type="button"
                    onClick={handleRefreshLogPreview}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-hairline bg-surface px-2 py-[2px] font-mono text-[10px] text-ink-secondary hover:border-hard hover:text-ink"
                  >
                    <RefreshIcon size={11} />
                    <span>{tr("Yenile")}</span>
                  </button>
                </div>
                <textarea
                  rows={7}
                  value={logPreview}
                  onChange={(e) => {
                    hasManualLogEditRef.current = true;
                    setLogPreview(e.target.value);
                  }}
                  placeholder={tr("Terminal çıktıları ve kurulum günlükleri burada otomatik yakalanır...")}
                  className="w-full resize-y rounded-[2px] border border-term-border bg-term-bg p-2.5 font-mono text-[11px] leading-[1.45] text-term-ink placeholder:text-term-muted focus:border-accent focus:outline-none"
                />
              </div>

              <Button
                variant="primary"
                fullWidth
                onClick={() => void handleDiagnose()}
                disabled={isAnalyzing}
              >
                {isAnalyzing
                  ? tr("Günlük Analiz Ediliyor...")
                  : tr("Son 50 Satırı Teşhis Et")}
              </Button>

              {doctorError ? (
                <AlertStrip variant="conflict">
                  <AlertIcon size={14} className="shrink-0 text-status-err" />
                  <span className="text-[11.5px] text-ink">{doctorError}</span>
                </AlertStrip>
              ) : null}

              {/* Teşhis Sonucu */}
              {diagnosis ? (
                <div className="flex flex-col gap-2.5 border-t border-hairline pt-3">
                  <AlertStrip variant="warn">
                    <AlertIcon
                      size={14}
                      className="shrink-0 text-status-warn"
                    />
                    <span className="text-[11px] font-medium text-ink">
                      {diagnosis.warning ||
                        tr("Önerilen komut asla otomatik çalıştırılmaz.")}
                    </span>
                  </AlertStrip>

                  <div className="rounded-[2px] border border-hairline bg-surface p-2.5">
                    <div className="font-sans text-[11.5px] text-ink-muted">
                      {tr("Özet")}
                    </div>
                    <div className="mt-1 text-[12px] font-medium text-ink">
                      {diagnosis.summary}
                    </div>

                    <div className="mt-2.5 font-sans text-[11.5px] text-ink-muted">
                      {tr("Kök Neden")}
                    </div>
                    <div className="mt-1 text-[11.5px] leading-relaxed text-ink-secondary">
                      {diagnosis.rootCause}
                    </div>

                    {diagnosis.suggestedCommand ? (
                      <>
                        <div className="mt-2.5 font-sans text-[11.5px] text-ink-muted">
                          {tr("Önerilen Komut")}
                        </div>
                        <pre className="mt-1 overflow-x-auto rounded-[2px] border border-term-border bg-term-bg px-2.5 py-2 font-mono text-[11.5px] text-term-ok">
                          {diagnosis.suggestedCommand}
                        </pre>
                      </>
                    ) : null}
                  </div>

                  {diagnosis.suggestedCommand ? (
                    <Button
                      variant="hard"
                      fullWidth
                      disabled={connectionStatus !== "connected"}
                      onClick={handleInjectApprovedCommand}
                    >
                      <CheckIcon size={13} />
                      {tr("Komutu Terminale Yaz (Onaylı)")}
                    </Button>
                  ) : null}

                  {commandInjectedNotice ? (
                    <div className="rounded-[2px] border border-status-ok bg-status-ok-soft px-2.5 py-1.5 font-mono text-[10.5px] text-status-ok">
                      {commandInjectedNotice}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </PanelBody>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
