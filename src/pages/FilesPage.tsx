import { PageHeader } from "../components/layout/PageHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CodeEditor,
  detectLineSeparator,
  type CursorInfo,
} from "../components/editor/CodeEditor";
import { EDITOR_LANGUAGES, detectLanguage } from "../components/editor/languages";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  FileIcon,
  FolderIcon,
  Panel,
  PanelBody,
  PanelHeader,
  RefreshIcon,
  ServerIcon,
  Tag,
} from "../components/ui";
import {
  ipcFilesDelete,
  ipcFilesList,
  ipcFilesMkdir,
  ipcFilesRead,
  ipcFilesWrite,
} from "../lib/ipc";
import {
  getTermuxBookmarks,
  getTermuxDefaultPath,
  isTermuxServer,
} from "../lib/platform";
import type {
  RemoteDirListing,
  RemoteFileContent,
  RemoteFileEntry,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr } from "../lib/tr";

const QUICK_BOOKMARKS = [
  "/etc/nginx",
  "/etc/systemd/system",
  "/root",
  "/var/log",
  "/opt",
  "/home",
] as const;

const DEFAULT_PATH = "/root";

function normalizeRemotePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "/";
  const collapsed = trimmed.replace(/\/+/g, "/");
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1);
  }
  return collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
}

function getParentPath(current: string): string {
  const normalized = normalizeRemotePath(current);
  if (normalized === "/") return "/";
  const idx = normalized.lastIndexOf("/");
  if (idx <= 0) return "/";
  return normalized.slice(0, idx);
}

function joinRemotePath(baseDir: string, name: string): string {
  const base = normalizeRemotePath(baseDir);
  const cleanName = name.trim().replace(/^\/+|\/+$/g, "");
  if (!cleanName) return base;
  return base === "/" ? `/${cleanName}` : `${base}/${cleanName}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sortEntries(entries: RemoteFileEntry[]): RemoteFileEntry[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, localeTag());
  });
}

export function FilesPage() {
  const activeServerId = useAppStore((s) => s.activeServerId);
  const servers = useAppStore((s) => s.servers);
  const inventories = useAppStore((s) => s.inventories);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const connectionEpoch = useAppStore((s) => s.connectionEpoch);

  const activeServer = useMemo(
    () => servers.find((s) => s.id === activeServerId) ?? null,
    [servers, activeServerId]
  );
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);
  const defaultPath = useMemo(
    () => (isTermux ? getTermuxDefaultPath(activeInventory) : DEFAULT_PATH),
    [isTermux, activeInventory]
  );
  const quickBookmarks = useMemo(
    () => (isTermux ? getTermuxBookmarks(activeInventory) : [...QUICK_BOOKMARKS]),
    [isTermux, activeInventory]
  );

  const [currentPath, setCurrentPath] = useState<string>(defaultPath);
  const [pathInput, setPathInput] = useState<string>(defaultPath);
  const [listing, setListing] = useState<RemoteDirListing | null>(null);
  const [loadingDir, setLoadingDir] = useState<boolean>(false);
  const [dirError, setDirError] = useState<string | null>(null);

  const [showMkdirBar, setShowMkdirBar] = useState<boolean>(false);
  const [newDirName, setNewDirName] = useState<string>("");
  const [creatingDir, setCreatingDir] = useState<boolean>(false);

  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(
    null
  );
  const [deletingPath, setDeletingPath] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<RemoteFileContent | null>(
    null
  );
  const [originalContent, setOriginalContent] = useState<string>("");
  const [editorContent, setEditorContent] = useState<string>("");
  const [loadingFile, setLoadingFile] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [createBackup, setCreateBackup] = useState<boolean>(true);
  const [savingFile, setSavingFile] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  /** Kaydedilmemiş değişiklik varken seçilen dosya; kullanıcı onaylayınca açılır. */
  const [pendingOpenPath, setPendingOpenPath] = useState<string | null>(null);
  const [languageId, setLanguageId] = useState("text");
  const [wrapLines, setWrapLines] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [cursor, setCursor] = useState<CursorInfo>({ line: 1, column: 1, lines: 1 });
  const [documentKey, setDocumentKey] = useState("");

  const isDirty = selectedFile !== null && editorContent !== originalContent;

  const sortedEntries = useMemo(
    () => (listing ? sortEntries(listing.entries) : []),
    [listing]
  );

  const loadDirectory = useCallback(
    async (targetPath: string) => {
      if (!activeServerId) return;
      const normalized = normalizeRemotePath(targetPath);
      setLoadingDir(true);
      setDirError(null);
      setPendingDeletePath(null);
      try {
        const res = await ipcFilesList(activeServerId, normalized);
        const resolvedPath = normalizeRemotePath(res.path || normalized);
        setListing(res);
        setCurrentPath(resolvedPath);
        setPathInput(resolvedPath);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : tr("Uzak dizin listesi alınamadı.");
        setDirError(msg);
      } finally {
        setLoadingDir(false);
      }
    },
    [activeServerId]
  );

  const openFile = useCallback(
    async (filePath: string) => {
      if (!activeServerId) return;
      setLoadingFile(true);
      setFileError(null);
      setStatusMessage(null);
      setPendingOpenPath(null);
      try {
        const res = await ipcFilesRead(activeServerId, filePath);
        setSelectedFile(res);
        setOriginalContent(res.content);
        setEditorContent(res.content);
        setLanguageId(detectLanguage(res.path, res.content));
        setDocumentKey(`${res.path}@${Date.now()}`);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : tr("Dosya içeriği okunamadı.");
        setFileError(msg);
      } finally {
        setLoadingFile(false);
      }
    },
    [activeServerId]
  );

  const defaultPathRef = useRef(defaultPath);
  defaultPathRef.current = defaultPath;

  useEffect(() => {
    setSelectedFile(null);
    setOriginalContent("");
    setEditorContent("");
    setFileError(null);
    setStatusMessage(null);
    setPendingDeletePath(null);
    setPendingOpenPath(null);
    setShowMkdirBar(false);
    setNewDirName("");

    if (activeServerId) {
      void loadDirectory(defaultPathRef.current);
    } else {
      setListing(null);
    }
  }, [activeServerId, isTermux, loadDirectory]);

  // Sunucu kimliği onaylandıktan sonra liste yeniden denenir; açık dosyaya dokunulmaz.
  const handledEpochRef = useRef(connectionEpoch);
  useEffect(() => {
    if (handledEpochRef.current === connectionEpoch) return;
    handledEpochRef.current = connectionEpoch;
    void loadDirectory(currentPath);
  }, [connectionEpoch, currentPath, loadDirectory]);

  const handlePathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDirectory(pathInput);
  };

  const handleGoParent = () => {
    const parent = getParentPath(currentPath);
    void loadDirectory(parent);
  };

  const handleCreateDir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServerId) return;
    const trimmed = newDirName.trim();
    if (!trimmed) return;

    const fullPath = trimmed.startsWith("/")
      ? normalizeRemotePath(trimmed)
      : joinRemotePath(currentPath, trimmed);

    setCreatingDir(true);
    setDirError(null);
    try {
      await ipcFilesMkdir(activeServerId, fullPath);
      setNewDirName("");
      setShowMkdirBar(false);
      setStatusMessage(tr("Klasör oluşturuldu: {0}", fullPath));
      await loadDirectory(currentPath);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : tr("Yeni klasör oluşturulamadı.");
      setDirError(msg);
    } finally {
      setCreatingDir(false);
    }
  };

  const handleConfirmDelete = async (entry: RemoteFileEntry) => {
    if (!activeServerId) return;
    setDeletingPath(entry.path);
    setDirError(null);
    try {
      await ipcFilesDelete(activeServerId, entry.path);
      setPendingDeletePath(null);
      if (selectedFile && selectedFile.path === entry.path) {
        setSelectedFile(null);
        setOriginalContent("");
        setEditorContent("");
      }
      setStatusMessage(tr("Silindi: {0}", entry.path));
      await loadDirectory(currentPath);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : tr("Öğe silinirken hata oluştu.");
      setDirError(msg);
    } finally {
      setDeletingPath(null);
    }
  };

  const handleRevert = () => {
    if (!selectedFile) return;
    setEditorContent(originalContent);
    setStatusMessage(tr("Değişiklikler geri alındı."));
  };

  const handleSaveFile = async () => {
    if (!activeServerId || !selectedFile || savingFile || !isDirty) return;
    setSavingFile(true);
    setFileError(null);
    setStatusMessage(null);
    try {
      const resultMsg = await ipcFilesWrite(
        activeServerId,
        selectedFile.path,
        editorContent,
        createBackup
      );
      const nextBytes = new TextEncoder().encode(editorContent).length;
      setOriginalContent(editorContent);
      setSelectedFile({
        ...selectedFile,
        content: editorContent,
        sizeBytes: nextBytes,
      });
      setStatusMessage(
        resultMsg ||
          tr("Kaydedildi: {0}{1}", selectedFile.path, createBackup ? tr(" (.forgessh.bak oluşturuldu)") : "")
      );
      await loadDirectory(currentPath);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : tr("Dosya sunucuya yazılamadı.");
      setFileError(msg);
    } finally {
      setSavingFile(false);
    }
  };

  if (!activeServerId) {
    return (
      <div className="space-y-4">
        <Panel>
          <PanelHeader title={tr("Uzak dosyalar")}>
            <span className="font-mono text-[11px] text-ink-secondary">
              {tr("Sunucu seçili değil")}
            </span>
          </PanelHeader>
          <PanelBody>
            <div className="flex flex-col items-start gap-4 py-4">
              <div className="flex items-center gap-3">
                <ServerIcon className="w-5 h-5 text-accent" />
                <div>
                  <p className="font-display text-sm font-semibold text-ink">
                    {tr("Aktif SSH sunucusu seçilmedi")}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {tr("Uzak dosya sistemine bağlanmak ve konfigürasyon dosyalarını düzenlemek için önce bir sunucu seçin veya ekleyin.")}
                  </p>
                </div>
              </div>
              <Button variant="primary" onClick={() => setActivePage("vault")}>
                {tr("06 / Kasa & Zırhlama Sayfasına Git")}
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader pageId="files">
        {isDirty && <Tag variant="warn">{tr("Kaydedilmemiş değişiklik")}</Tag>}
      </PageHeader>

      <Panel>
        <PanelBody className="space-y-3">
          {/* Hızlı Konfigürasyon Yer İmleri */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-sans text-[11.5px] text-ink-secondary mr-1">
              {tr("Yer imleri:")}
            </span>
            {quickBookmarks.map((bookmark) => {
              const active = normalizeRemotePath(currentPath) === bookmark;
              return (
                <button
                  key={bookmark}
                  type="button"
                  onClick={() => void loadDirectory(bookmark)}
                  className={`px-2 py-1 font-mono text-[11px] rounded-[2px] border transition-colors cursor-pointer ${
                    active
                      ? "bg-ink text-card border-ink"
                      : "bg-card text-ink border-hairline hover:border-hard hover:bg-hover"
                  }`}
                >
                  {bookmark}
                </button>
              );
            })}
          </div>

          {/* Yol Çubuğu */}
          <form
            onSubmit={handlePathSubmit}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="/etc/nginx"
              spellCheck={false}
              aria-label={tr("Uzak dizin yolu")}
              className="flex-1 min-w-[220px] px-2.5 py-1.5 font-mono text-[12px] bg-surface text-ink border border-hairline focus:border-accent focus:outline-none rounded-[2px]"
            />
            <Button type="submit" variant="default" size="sm">
              {tr("Git")}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleGoParent}
              disabled={normalizeRemotePath(currentPath) === "/" || loadingDir}
            >
              {tr("Üst Dizin (..)")}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => void loadDirectory(currentPath)}
              disabled={loadingDir}
            >
              <RefreshIcon className="w-3.5 h-3.5" />
              {tr("Yenile")}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => {
                setShowMkdirBar((prev) => !prev);
                setNewDirName("");
              }}
            >
              {tr("Yeni Klasör")}
            </Button>
          </form>

          {/* Yeni Klasör Satırı */}
          {showMkdirBar && (
            <form
              onSubmit={handleCreateDir}
              className="flex flex-wrap items-center gap-2 p-2 bg-surface border border-hairline rounded-[2px]"
            >
              <span className="font-mono text-[11px] text-ink-secondary">
                {currentPath === "/" ? "/" : `${currentPath}/`}
              </span>
              <input
                type="text"
                value={newDirName}
                onChange={(e) => setNewDirName(e.target.value)}
                placeholder={tr("yeni-klasor-adi")}
                spellCheck={false}
                autoFocus
                className="flex-1 min-w-[180px] px-2 py-1 font-mono text-[12px] bg-card text-ink border border-hairline focus:border-accent focus:outline-none rounded-[2px]"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={creatingDir || !newDirName.trim()}
              >
                {creatingDir ? tr("Oluşturuluyor...") : tr("Oluştur")}
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  setShowMkdirBar(false);
                  setNewDirName("");
                }}
              >
                {tr("İptal")}
              </Button>
            </form>
          )}

          {dirError && (
            <AlertStrip variant="conflict">
              <AlertIcon className="w-4 h-4 shrink-0" />
              <span>{dirError}</span>
            </AlertStrip>
          )}

          {statusMessage && !dirError && !fileError && (
            <AlertStrip variant="protected">
              <CheckIcon className="w-4 h-4 shrink-0" />
              <span className="font-mono text-[11px]">{statusMessage}</span>
            </AlertStrip>
          )}
        </PanelBody>
      </Panel>

      {/* 2 Kolonlu Çalışma Alanı */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Sol Kolon (4 birim) — Dizin Listesi */}
        <div className="lg:col-span-4">
          <Panel className="h-full flex flex-col">
            <PanelHeader
              title={tr("Dizin İçeriği")}
              right={
                <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                  {tr("{0} öğe", sortedEntries.length)}
                </span>
              }
            >
              <span className="font-mono text-[11px] text-ink-secondary truncate">
                {currentPath}
              </span>
            </PanelHeader>
            <PanelBody className="p-0 flex-1 overflow-hidden">
              {loadingDir ? (
                <div className="p-4 font-mono text-[12px] text-ink-secondary">
                  {tr("Dizin okunuyor: {0}...", currentPath)}
                </div>
              ) : sortedEntries.length === 0 ? (
                <div className="p-4 font-mono text-[12px] text-ink-secondary">
                  {tr("Bu dizin boş.")}
                </div>
              ) : (
                <div className="divide-y divide-hairline max-h-[max(560px,calc(100vh-320px))] overflow-y-auto">
                  {sortedEntries.map((entry) => {
                    const isSelected =
                      !entry.isDir && selectedFile?.path === entry.path;
                    const isConfirming = pendingDeletePath === entry.path;
                    const isDeleting = deletingPath === entry.path;

                    return (
                      <div
                        key={entry.path}
                        onClick={() => {
                          if (entry.isDir) {
                            void loadDirectory(entry.path);
                          } else if (isDirty) {
                            if (!isSelected) setPendingOpenPath(entry.path);
                          } else {
                            void openFile(entry.path);
                          }
                        }}
                        className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-surface border-l-2 border-l-accent"
                            : "hover:bg-hover"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            {entry.isDir ? (
                              <FolderIcon size={14} className="text-status-warn" />
                            ) : (
                              <FileIcon size={14} className="text-ink-muted" />
                            )}
                            <span
                              className={`font-mono text-[12.5px] text-ink truncate ${
                                entry.isDir ? "font-semibold" : ""
                              }`}
                            >
                              {entry.name}
                              {entry.isDir ? "/" : ""}
                            </span>
                          </div>
                          <div className="mt-1 pl-[22px] flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                            <span>{entry.permissions || "---"}</span>
                            <span>
                              {entry.isDir
                                ? tr("Dizin")
                                : formatBytes(entry.sizeBytes)}
                            </span>
                            <span>{entry.modified || "-"}</span>
                          </div>
                        </div>

                        <div
                          className="shrink-0 flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleConfirmDelete(entry)}
                                className="px-2 py-1 font-mono text-[10px] bg-accent text-accent-ink border border-accent rounded-[2px] cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? "..." : tr("Sil Onayla")}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setPendingDeletePath(null)}
                                className="px-1.5 py-1 font-mono text-[10px] bg-surface text-ink border border-hairline rounded-[2px] cursor-pointer"
                              >
                                {tr("İptal")}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeletePath(entry.path)}
                              className="px-2 py-1 text-[11.5px] text-ink-muted hover:text-accent border border-transparent hover:border-accent rounded-[2px] cursor-pointer transition-colors"
                            >
                              {tr("Sil")}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </PanelBody>
          </Panel>
        </div>

        {/* Sağ Kolon (8 birim) — Konfigürasyon Editörü */}
        <div className="lg:col-span-8 min-w-0">
          <Panel
            className={
              expanded && selectedFile
                ? "fixed inset-0 z-40 flex flex-col"
                : "h-full flex flex-col"
            }
          >
            <PanelHeader
              title={tr("Konfigürasyon Editörü")}
              right={
                selectedFile ? (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                      {formatBytes(selectedFile.sizeBytes)}
                    </span>
                    {isDirty ? (
                      <Tag variant="warn">{tr("Değiştirildi")}</Tag>
                    ) : (
                      <Tag variant="default">{tr("Değişmedi")}</Tag>
                    )}
                  </div>
                ) : undefined
              }
            >
              <span className="font-mono text-[11px] text-ink-secondary truncate">
                {selectedFile
                  ? selectedFile.path
                  : tr("Düzenlemek için soldan bir dosya seçin")}
              </span>
            </PanelHeader>
            <PanelBody className="flex-1 min-h-0 flex flex-col gap-3">
              {fileError && (
                <AlertStrip variant="conflict">
                  <AlertIcon className="w-4 h-4 shrink-0" />
                  <span>{fileError}</span>
                </AlertStrip>
              )}

              {pendingOpenPath && (
                <AlertStrip
                  variant="warn"
                  right={
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => void openFile(pendingOpenPath)}
                      >
                        {tr("Kaydetmeden Aç")}
                      </Button>
                      <Button size="sm" onClick={() => setPendingOpenPath(null)}>
                        {tr("Vazgeç")}
                      </Button>
                    </>
                  }
                >
                  <AlertIcon className="w-4 h-4 shrink-0 text-status-warn" />
                  <span className="text-[12.5px] text-ink">
                    {tr("Bu dosyada kaydedilmemiş değişiklikler var. Başka dosya açarsanız kaybolur.")}
                  </span>
                </AlertStrip>
              )}

              {loadingFile ? (
                <div className="flex-1 min-h-[440px] flex items-center justify-center bg-surface border border-hairline rounded-[2px] font-mono text-[12px] text-ink-secondary">
                  {tr("Dosya sunucudan okunuyor...")}
                </div>
              ) : selectedFile ? (
                <>
                  <div
                    className={`flex flex-col border border-hairline rounded-[2px] focus-within:border-hard ${
                      expanded
                        ? "flex-1 min-h-0"
                        : "h-[max(440px,calc(100vh-400px))]"
                    }`}
                  >
                    <div className="flex-1 min-h-0">
                      <CodeEditor
                        documentKey={documentKey}
                        value={editorContent}
                        languageId={languageId}
                        wrap={wrapLines}
                        ariaLabel={tr("Uzak dosya konfigürasyon editörü")}
                        onChange={setEditorContent}
                        onSave={() => void handleSaveFile()}
                        onCursor={setCursor}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-hairline bg-surface px-3 py-1.5 text-[12px] text-ink-secondary">
                      <div className="flex flex-wrap items-center gap-x-4 tabular-nums">
                        <span>
                          {tr("Satır {0}, sütun {1}", cursor.line, cursor.column)}
                        </span>
                        <span>{tr("{0} satır", cursor.lines)}</span>
                        <span>
                          {detectLineSeparator(originalContent) === "\r\n"
                            ? "CRLF"
                            : "LF"}
                        </span>
                        <span className="text-ink-muted">
                          {tr("Kaydet Ctrl+S · Bul Ctrl+F")}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={wrapLines}
                            onChange={(e) => setWrapLines(e.target.checked)}
                            className="h-3.5 w-3.5 accent-accent"
                          />
                          {tr("Satırları kaydır")}
                        </label>
                        <select
                          value={languageId}
                          aria-label={tr("Renklendirme dili")}
                          onChange={(e) => setLanguageId(e.target.value)}
                          className="rounded-[2px] border border-hairline bg-card px-2 py-1 text-[12px] text-ink focus:border-hard focus:outline-none"
                        >
                          {EDITOR_LANGUAGES.map((lang) => (
                            <option key={lang.id} value={lang.id}>
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
                    <label className="flex items-center gap-2 text-xs text-ink cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={createBackup}
                        onChange={(e) => setCreateBackup(e.target.checked)}
                        className="accent-accent w-3.5 h-3.5 rounded-[2px]"
                      />
                      <span>
                        {tr("Kaydetmeden önce")}{" "}
                        <code className="font-mono text-[11px] px-1 py-0.5 bg-surface border border-hairline rounded-[2px]">
                          .forgessh.bak
                        </code>{" "}{tr("yedeği al")}
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => setExpanded((prev) => !prev)}
                      >
                        {expanded ? tr("Küçült") : tr("Tam Ekran")}
                      </Button>
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={!isDirty || savingFile}
                        onClick={handleRevert}
                      >
                        {tr("Geri Al")}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={savingFile || !isDirty}
                        onClick={() => void handleSaveFile()}
                      >
                        {savingFile ? tr("Kaydediliyor...") : tr("Sunucuda Kaydet")}
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 min-h-[440px] flex flex-col items-center justify-center gap-2 bg-surface border border-hairline rounded-[2px] p-6 text-center">
                  <p className="font-mono text-[12px] text-ink">
                    {tr("Henüz bir dosya açılmadı")}
                  </p>
                  <p className="text-xs text-ink-secondary max-w-md">
                    {tr("Sol taraftaki dizin listesinden bir konfigürasyon dosyası seçerek içeriğini görüntüleyebilir ve güvenli yedekleme ile düzenleyebilirsiniz.")}
                  </p>
                </div>
              )}
            </PanelBody>
          </Panel>
        </div>
      </div>
    </div>
  );
}
