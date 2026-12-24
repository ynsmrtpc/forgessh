import { StreamLanguage, type StreamParser } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tr } from "../../lib/tr";

export interface EditorLanguage {
  id: string;
  label: string;
  /** Dil paketi yalnızca gerektiğinde yüklenir. */
  load: () => Promise<Extension>;
}

const stream = (parser: StreamParser<unknown>): Extension =>
  StreamLanguage.define(parser);

/** sshd_config, fstab, hosts, crontab, Apache/Caddy gibi "anahtar değer # yorum" dosyaları. */
const confParser: StreamParser<{ lineHead: boolean }> = {
  name: "conf",
  startState: () => ({ lineHead: true }),
  token(stream, state) {
    if (stream.sol()) state.lineHead = true;
    if (stream.eatSpace()) return null;
    if (stream.match(/^[#;].*/)) return "comment";
    if (stream.match(/^"(?:\\.|[^"\\])*"?/) || stream.match(/^'[^']*'?/)) {
      state.lineHead = false;
      return "string";
    }
    if (stream.match(/^<\/?[\w-]+|^>/)) {
      state.lineHead = false;
      return "tagName";
    }
    if (stream.match(/^\$\{?\w+\}?|^%\{?\w+\}?/)) return "variableName.special";
    if (stream.match(/^\d+(?:\.\d+){3}(?:\/\d+)?(?::\d+)?(?![\w.])/)) {
      state.lineHead = false;
      return "number";
    }
    if (stream.match(/^\d+[kKmMgGsSdDhH]?(?![\w.])/)) {
      state.lineHead = false;
      return "number";
    }
    if (stream.match(/^(?:yes|no|on|off|true|false|none|all|allow|deny)(?![\w-])/i)) {
      state.lineHead = false;
      return "bool";
    }
    if (stream.match(/^[{}()[\]=,]/)) return "punctuation";
    if (stream.match(/^[^\s"'#;=,{}()[\]<>$%]+/)) {
      const head = state.lineHead;
      state.lineHead = false;
      return head ? "keyword" : null;
    }
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: "#" } },
};

/** CodeMirror'ın hazır nginx kipi yalnızca yönergeleri boyar; değerler, adresler ve değişkenler düz kalır. */
const nginxParser: StreamParser<{ directive: boolean }> = {
  name: "nginx",
  startState: () => ({ directive: true }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^#.*/)) return "comment";
    if (stream.match(/^[;{}]/)) {
      state.directive = true;
      return "punctuation";
    }
    if (state.directive) {
      state.directive = false;
      if (stream.match(/^(?:http|server|location|upstream|events|stream|mail|map|geo|types|if|limit_except|split_clients)(?=[\s{])/)) {
        return "typeName";
      }
      return stream.match(/^[^\s;{}]+/) ? "keyword" : null;
    }
    if (stream.match(/^"(?:\\.|[^"\\])*"?/) || stream.match(/^'(?:\\.|[^'\\])*'?/)) return "string";
    if (stream.match(/^\$\{?\w+\}?/)) return "variableName.special";
    if (stream.match(/^(?:https?|unix|fastcgi|grpcs?):[^\s;$]*/)) return "string";
    if (stream.match(/^(?:on|off|auto|default_server|ssl|http2|any|all|none|always|permanent|redirect|last|break)(?![\w./-])/)) return "bool";
    if (stream.match(/^\d+(?:\.\d+){3}(?:\/\d+)?(?::\d+)?(?![\w.])/)) return "number";
    if (stream.match(/^\d+(?:ms|[kKmMgGsShHdDwWyY])?(?![\w.])/)) return "number";
    if (stream.match(/^(?:~\*|\^~|[~=])/)) return "operator";
    if (!stream.match(/^[^\s;{}"'$]+/)) stream.next();
    return null;
  },
  languageData: { commentTokens: { line: "#" } },
};

const logParser: StreamParser<unknown> = {
  name: "log",
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^\[?\d{4}[-/]\d{2}[-/]\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\]?/)) return "comment";
    if (stream.sol() && stream.match(/^[A-Z][a-z]{2}\s+\d+ \d{2}:\d{2}:\d{2}/)) return "comment";
    if (stream.match(/^(?:emerg|alert|crit(?:ical)?|fatal|error|err|failed|failure|denied)(?![\w])/i)) return "invalid";
    if (stream.match(/^warn(?:ing)?(?!\w)/i)) return "bool";
    if (stream.match(/^(?:info|notice|debug|success|started|ok)(?!\w)/i)) return "keyword";
    if (stream.match(/^"(?:\\.|[^"\\])*"/)) return "string";
    if (stream.match(/^\d+(?:\.\d+){3}(?::\d+)?/)) return "number";
    if (stream.match(/^\d+(?![\w])/)) return "number";
    if (!stream.match(/^[\w.-]+/)) stream.next();
    return null;
  },
};

export const EDITOR_LANGUAGES: readonly EditorLanguage[] = [
  { id: "text", get label() { return tr("Düz metin"); }, load: async () => [] },
  { id: "conf", get label() { return tr("Ayar dosyası"); }, load: async () => stream(confParser as StreamParser<unknown>) },
  { id: "nginx", label: "Nginx", load: async () => stream(nginxParser as StreamParser<unknown>) },
  { id: "ini", label: "INI / systemd / .env", load: async () => stream((await import("@codemirror/legacy-modes/mode/properties")).properties) },
  { id: "yaml", label: "YAML", load: async () => (await import("@codemirror/lang-yaml")).yaml() },
  { id: "json", label: "JSON", load: async () => (await import("@codemirror/lang-json")).json() },
  { id: "toml", label: "TOML", load: async () => stream((await import("@codemirror/legacy-modes/mode/toml")).toml) },
  { id: "shell", label: "Shell", load: async () => stream((await import("@codemirror/legacy-modes/mode/shell")).shell) },
  { id: "dockerfile", label: "Dockerfile", load: async () => stream((await import("@codemirror/legacy-modes/mode/dockerfile")).dockerFile) },
  { id: "php", label: "PHP", load: async () => (await import("@codemirror/lang-php")).php() },
  { id: "javascript", label: "JavaScript", load: async () => (await import("@codemirror/lang-javascript")).javascript({ jsx: true }) },
  { id: "typescript", label: "TypeScript", load: async () => (await import("@codemirror/lang-javascript")).javascript({ jsx: true, typescript: true }) },
  { id: "html", label: "HTML", load: async () => (await import("@codemirror/lang-html")).html() },
  { id: "css", label: "CSS", load: async () => (await import("@codemirror/lang-css")).css() },
  { id: "python", label: "Python", load: async () => (await import("@codemirror/lang-python")).python() },
  { id: "sql", label: "SQL", load: async () => (await import("@codemirror/lang-sql")).sql() },
  { id: "xml", label: "XML", load: async () => (await import("@codemirror/lang-xml")).xml() },
  { id: "markdown", label: "Markdown", load: async () => (await import("@codemirror/lang-markdown")).markdown() },
  { id: "lua", label: "Lua", load: async () => stream((await import("@codemirror/legacy-modes/mode/lua")).lua) },
  { id: "perl", label: "Perl", load: async () => stream((await import("@codemirror/legacy-modes/mode/perl")).perl) },
  { id: "ruby", label: "Ruby", load: async () => stream((await import("@codemirror/legacy-modes/mode/ruby")).ruby) },
  { id: "log", label: "Log", load: async () => stream(logParser) },
];

const BY_EXTENSION: Record<string, string> = {
  yml: "yaml", yaml: "yaml",
  json: "json", jsonc: "json", webmanifest: "json", map: "json",
  toml: "toml",
  sh: "shell", bash: "shell", zsh: "shell", profile: "shell",
  php: "php", phtml: "php", inc: "php",
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", tsx: "typescript",
  html: "html", htm: "html", vue: "html",
  css: "css", scss: "css", less: "css",
  py: "python",
  sql: "sql",
  xml: "xml", svg: "xml", plist: "xml",
  md: "markdown", markdown: "markdown",
  lua: "lua", pl: "perl", pm: "perl", rb: "ruby",
  log: "log", err: "log", out: "log",
  ini: "ini", env: "ini", properties: "ini", cnf: "ini", desktop: "ini",
  service: "ini", timer: "ini", socket: "ini", mount: "ini", target: "ini", path: "ini",
  network: "ini", netdev: "ini", override: "ini",
  conf: "conf", cfg: "conf", config: "conf", rules: "conf", list: "conf", local: "conf",
};

const BY_NAME: readonly [RegExp, string][] = [
  [/^(dockerfile|containerfile)(\..+)?$/, "dockerfile"],
  [/^\.env(\..+)?$/, "ini"],
  [/^\.?(bashrc|bash_profile|bash_aliases|bash_logout|profile|zshrc|zprofile)$/, "shell"],
  [/^(makefile|crontab|fstab|hosts|hostname|resolv\.conf|sudoers|caddyfile|passwd|group|exports|\.htaccess|\.gitignore|\.dockerignore)$/, "conf"],
  [/^(ssh|sshd)_config$/, "conf"],
  [/^(syslog|messages|dmesg)$/, "log"],
  [/^my\.cnf$|^php\.ini$|^\.gitconfig$|^\.editorconfig$/, "ini"],
];

const SHEBANG: readonly [RegExp, string][] = [
  [/\b(ba|z|da|k)?sh\b/, "shell"],
  [/\bpython/, "python"],
  [/\b(node|bun|deno)\b/, "javascript"],
  [/\bphp/, "php"],
  [/\bperl/, "perl"],
  [/\bruby/, "ruby"],
];

/** Dosya yolu ve içeriğinden dil kimliğini tahmin eder. */
export function detectLanguage(path: string, content: string): string {
  // Yedek ve döndürülmüş dosyalar asıl dosyanın diliyle açılır (nginx.conf.bak, app.log.1).
  const name = (path.split("/").pop() ?? "")
    .toLowerCase()
    .replace(/(\.forgessh)?\.(bak|old|orig|save|dist|example|sample|dpkg-\w+)$/, "")
    .replace(/\.\d+$/, "");

  const byName = BY_NAME.find(([pattern]) => pattern.test(name));
  if (byName) return byName[1];

  const firstLine = content.slice(0, 200).split("\n", 1)[0];
  if (firstLine.startsWith("#!")) {
    const shebang = SHEBANG.find(([pattern]) => pattern.test(firstLine));
    if (shebang) return shebang[1];
  }

  const looksLikeNginx =
    /\/(nginx|openresty)\//.test(path) ||
    /^\s*(server|upstream|location|http|events)\b[^\n;]*\{/m.test(content);
  const looksLikeIni = /^\s*\[[^\]\n]+\]\s*$/m.test(content);

  const ext = name.includes(".") ? name.split(".").pop()! : "";
  const byExtension = BY_EXTENSION[ext];
  if (byExtension && byExtension !== "conf") return byExtension;
  if (looksLikeNginx && !/caddy|apache|httpd/i.test(path)) return "nginx";
  if (looksLikeIni) return "ini";
  if (byExtension) return byExtension;

  if (/^\s*[{[]/.test(content)) {
    try {
      JSON.parse(content);
      return "json";
    } catch {
      // JSON değilse aşağıdaki varsayılanlara düşer.
    }
  }
  if (/^\s*<\?xml/.test(content)) return "xml";
  if (/^\s*<\?php/.test(content)) return "php";
  if (/^\/var\/log\//.test(path)) return "log";
  if (/^\/(etc|data\/data\/com\.termux\/files\/usr\/etc)\//.test(path)) return "conf";
  return "text";
}
