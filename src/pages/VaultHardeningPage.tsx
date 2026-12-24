import { PageHeader } from "../components/layout/PageHeader";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { TermuxSetupPanel } from "../components/termux/TermuxSetupPanel";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  CheckIcon,
  Led,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  QueueIcon,
  ServerIcon,
  ShieldIcon,
  Tag,
} from "../components/ui";
import {
  ipcGenerateHardeningSteps,
  ipcVaultStatus,
  isTauriRuntime,
} from "../lib/ipc";
import {
  DEFAULT_LINUX_PORT,
  DEFAULT_TERMUX_PORT,
  isTermuxServer,
} from "../lib/platform";
import type {
  HardeningConfig,
  ServerProfile,
  ServerType,
  SshAuthKind,
  VaultStatus,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { tr, trBackend } from "../lib/tr";

const DAY0_RECIPE_ID = "day0-hardening";

interface CheckboxRowProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  description: string;
  badge?: string;
}

function CheckboxRow({
  id,
  checked,
  onChange,
  title,
  description,
  badge,
}: CheckboxRowProps) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-start gap-3 rounded-[2px] border px-3 py-2.5 transition-colors duration-100 ${
        checked
          ? "border-hairline bg-hover"
          : "border-hairline bg-surface hover:border-hard"
      }`}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border transition-colors duration-100 peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-accent ${
          checked
            ? "border-accent bg-accent text-accent-ink"
            : "border-ink-muted bg-card text-transparent"
        }`}
      >
        <CheckIcon size={11} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-display text-[13px] font-bold text-ink">
            {title}
          </span>
          {badge && (
            <span className="rounded-[2px] border border-hairline bg-card px-1.5 py-[1px] font-mono text-[10px] text-ink-secondary">
              {badge}
            </span>
          )}
        </span>
        <span className="text-[12px] leading-snug text-ink-secondary">
          {description}
        </span>
      </span>
    </label>
  );
}

function formatFingerprintShort(fingerprint: string): string {
  const trimmed = fingerprint.trim();
  if (trimmed.length <= 24) return trimmed;
  return `${trimmed.slice(0, 16)}…${trimmed.slice(-6)}`;
}

function parsePortList(raw: string): number[] {
  const unique = new Set<number>();
  for (const token of raw.split(/[\s,;]+/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      unique.add(parsed);
    }
  }
  return Array.from(unique);
}

export function VaultHardeningPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActiveServerId = useAppStore((s) => s.setActiveServerId);
  const inventories = useAppStore((s) => s.inventories);
  const saveServer = useAppStore((s) => s.saveServer);
  const deleteServer = useAppStore((s) => s.deleteServer);
  const queue = useAppStore((s) => s.queue);
  const addToQueue = useAppStore((s) => s.addToQueue);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const setActivePage = useAppStore((s) => s.setActivePage);

  // Sunucu Kasası formu (ekleme & düzenleme)
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [editingOriginalAuthKind, setEditingOriginalAuthKind] =
    useState<SshAuthKind | null>(null);
  const [serverName, setServerName] = useState("");
  const [host, setHost] = useState("");
  const [portInput, setPortInput] = useState(DEFAULT_LINUX_PORT);
  const [portTouched, setPortTouched] = useState(false);
  const [username, setUsername] = useState("root");
  const [serverType, setServerType] = useState<ServerType>("auto");
  const [authKind, setAuthKind] = useState<SshAuthKind>("key_file");
  const [privateKeyPath, setPrivateKeyPath] = useState("~/.ssh/id_ed25519");
  const [password, setPassword] = useState("");
  const [sudoPassword, setSudoPassword] = useState("");
  const [clearSudoPassword, setClearSudoPassword] = useState(false);
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [savingServer, setSavingServer] = useState(false);
  const [deletingServerId, setDeletingServerId] = useState<string | null>(null);
  const [vaultFeedback, setVaultFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // İlk Gün Zırhlama (Day-0) ayarları
  const [copySshKey, setCopySshKey] = useState(false);
  const [publicKeyContent, setPublicKeyContent] = useState("");
  const [disableRootLogin, setDisableRootLogin] = useState(true);
  const [disablePasswordAuth, setDisablePasswordAuth] = useState(true);
  const [useCustomSshPort, setUseCustomSshPort] = useState(true);
  const [customSshPortInput, setCustomSshPortInput] = useState("2222");
  const [enableUfw, setEnableUfw] = useState(true);
  const [ufwPortsInput, setUfwPortsInput] = useState("80, 443");
  const [enableFail2ban, setEnableFail2ban] = useState(true);
  const [enableUnattendedUpgrades, setEnableUnattendedUpgrades] = useState(true);

  const [queueingPlan, setQueueingPlan] = useState(false);
  const [hardeningError, setHardeningError] = useState<string | null>(null);

  const activeServer =
    servers.find((item) => item.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer ? inventories[activeServer.id] : undefined;
  const isActiveTermux = isTermuxServer(activeServer, activeInventory);
  const isEditing = editingServerId !== null;
  const [serverFormOpen, setServerFormOpen] = useState(false);
  const formVisible = servers.length === 0 || serverFormOpen || isEditing;
  const authKindChangedWhileEditing =
    isEditing &&
    editingOriginalAuthKind !== null &&
    editingOriginalAuthKind !== authKind;
  const isHardeningQueued = queue.some((item) => item.recipeId === DAY0_RECIPE_ID);

  const sudoPasswordStored = Boolean(
    servers.find((srv) => srv.id === editingServerId)?.sudoPasswordConfigured
  );

  useEffect(() => {
    void ipcVaultStatus()
      .then(setVaultStatus)
      .catch(() => setVaultStatus(null));
  }, []);

  function resetServerForm() {
    setEditingServerId(null);
    setEditingOriginalAuthKind(null);
    setServerName("");
    setHost("");
    setPortInput(DEFAULT_LINUX_PORT);
    setPortTouched(false);
    setUsername("root");
    setServerType("auto");
    setAuthKind("key_file");
    setPrivateKeyPath("~/.ssh/id_ed25519");
    setPassword("");
    setSudoPassword("");
    setClearSudoPassword(false);
    setServerFormOpen(false);
  }

  function handleSelectServerType(nextType: ServerType) {
    setServerType(nextType);
    const trimmedPort = portInput.trim();
    if (nextType === "termux") {
      if (!portTouched && (trimmedPort === "" || trimmedPort === DEFAULT_LINUX_PORT)) {
        setPortInput(DEFAULT_TERMUX_PORT);
      }
    } else if (!portTouched && trimmedPort === DEFAULT_TERMUX_PORT) {
      setPortInput(DEFAULT_LINUX_PORT);
    }
  }

  function handleEditServer(srv: ServerProfile) {
    setVaultFeedback(null);
    setEditingServerId(srv.id);
    setEditingOriginalAuthKind(srv.authKind);
    setServerName(srv.name);
    setHost(srv.host);
    setPortInput(String(srv.port));
    setPortTouched(true);
    setUsername(srv.username);
    setServerType(srv.serverType ?? "auto");
    setAuthKind(srv.authKind);
    setPrivateKeyPath("");
    setPassword("");
    setSudoPassword("");
    setClearSudoPassword(false);
  }

  const parsedCustomSshPort = Number(customSshPortInput.trim());
  const isCustomPortValid =
    !useCustomSshPort ||
    (Number.isInteger(parsedCustomSshPort) &&
      parsedCustomSshPort >= 1 &&
      parsedCustomSshPort <= 65535);

  const parsedUfwPorts = useMemo(
    () => parsePortList(ufwPortsInput),
    [ufwPortsInput]
  );

  const hardeningConfig = useMemo<HardeningConfig>(
    () => ({
      copySshKey,
      publicKeyContent: copySshKey ? publicKeyContent.trim() : undefined,
      disableRootLogin,
      disablePasswordAuth,
      customSshPort:
        useCustomSshPort &&
        Number.isInteger(parsedCustomSshPort) &&
        parsedCustomSshPort >= 1 &&
        parsedCustomSshPort <= 65535
          ? parsedCustomSshPort
          : undefined,
      enableUfw,
      ufwAllowedPorts: parsedUfwPorts,
      enableFail2ban,
      enableUnattendedUpgrades,
    }),
    [
      copySshKey,
      publicKeyContent,
      disableRootLogin,
      disablePasswordAuth,
      useCustomSshPort,
      parsedCustomSshPort,
      enableUfw,
      parsedUfwPorts,
      enableFail2ban,
      enableUnattendedUpgrades,
    ]
  );

  const connectsAsRoot = activeServer?.username === "root";
  const connectsWithPassword = activeServer?.authKind === "password";
  const activeServerPort = activeServer?.port;

  const [previewSteps, setPreviewSteps] = useState<string[]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Ön izleme, çalıştırılacak planın aynısıdır: adımlar yalnızca arka uçta üretilir.
  useEffect(() => {
    if (!isTauriRuntime() || !activeServer?.id || isActiveTermux) {
      setPreviewSteps([]);
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    ipcGenerateHardeningSteps(hardeningConfig, {
      serverId: activeServer.id,
      serverType: activeServer.serverType,
    })
      .then((steps) => {
        if (cancelled) return;
        setPreviewSteps(steps);
        setPreviewError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewSteps([]);
        setPreviewError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [
    hardeningConfig,
    activeServer?.id,
    activeServer?.serverType,
    activeServer?.username,
    activeServer?.authKind,
    isActiveTermux,
  ]);

  async function handleSaveServer(e: FormEvent) {
    e.preventDefault();
    setVaultFeedback(null);

    const trimmedName = serverName.trim();
    const trimmedHost = host.trim();
    const defaultPort = serverType === "termux" ? DEFAULT_TERMUX_PORT : DEFAULT_LINUX_PORT;
    const trimmedUsername =
      username.trim() || (serverType === "termux" ? "u0_a0" : "root");
    const parsedPort = Number(portInput.trim() || defaultPort);

    if (!trimmedName) {
      setVaultFeedback({ type: "err", text: tr("Sunucu adı zorunludur.") });
      return;
    }
    if (!trimmedHost) {
      setVaultFeedback({ type: "err", text: tr("Host veya IP adresi zorunludur.") });
      return;
    }
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setVaultFeedback({
        type: "err",
        text: tr("Port 1 ile 65535 arasında geçerli bir tam sayı olmalıdır."),
      });
      return;
    }
    if (
      (!isEditing || authKindChangedWhileEditing) &&
      authKind === "key_file" &&
      !privateKeyPath.trim()
    ) {
      setVaultFeedback({
        type: "err",
        text: authKindChangedWhileEditing
          ? tr("Kimlik doğrulama türü SSH anahtarına değiştirildi; kaydetmeden önce yeni anahtar dosya yolunu girin.")
          : tr("SSH anahtar dosya yolu boş bırakılamaz."),
      });
      return;
    }
    if (
      (!isEditing || authKindChangedWhileEditing) &&
      authKind === "password" &&
      !password
    ) {
      setVaultFeedback({
        type: "err",
        text: authKindChangedWhileEditing
          ? tr("Kimlik doğrulama türü parolaya değiştirildi; kaydetmeden önce yeni SSH parolasını girin.")
          : tr("Parola doğrulaması için parola girilmelidir."),
      });
      return;
    }

    setSavingServer(true);
    try {
      const saved = await saveServer({
        id: editingServerId ?? undefined,
        name: trimmedName,
        host: trimmedHost,
        port: parsedPort,
        username: trimmedUsername,
        authKind,
        serverType,
        privateKeyPath:
          authKind === "key_file" && privateKeyPath.trim()
            ? privateKeyPath.trim()
            : undefined,
        password: authKind === "password" && password ? password : undefined,
        sudoPassword: sudoPassword || (clearSudoPassword ? "" : undefined),
      });
      const wasEditing = isEditing;
      resetServerForm();
      setVaultFeedback({
        type: "ok",
        text: wasEditing
          ? tr("{0} bilgileri güncellendi ve envanter yeniden taranıyor.", saved.name)
          : tr("{0} yerel kasaya şifrelenerek kaydedildi ve aktif seçildi.", saved.name),
      });
    } catch (err) {
      setVaultFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : tr("Sunucu kasaya kaydedilirken hata oluştu."),
      });
    } finally {
      setSavingServer(false);
    }
  }

  async function handleDeleteServer(id: string) {
    if (deletingServerId) return;
    setVaultFeedback(null);
    setDeletingServerId(id);
    try {
      await deleteServer(id);
      if (editingServerId === id) {
        resetServerForm();
      }
    } catch (err) {
      setVaultFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : tr("Sunucu kasadan silinirken hata oluştu."),
      });
    } finally {
      setDeletingServerId(null);
    }
  }

  async function handleQueueHardening() {
    setHardeningError(null);

    if (copySshKey && !publicKeyContent.trim()) {
      setHardeningError(
        tr("SSH açık anahtar kopyalama seçili; lütfen geçerli bir açık anahtar (id_ed25519.pub) yapıştırın.")
      );
      return;
    }
    if (!isCustomPortValid) {
      setHardeningError(
        tr("Özel SSH portu 1 ile 65535 arasında geçerli bir tam sayı olmalıdır.")
      );
      return;
    }

    if (!isTauriRuntime()) {
      setHardeningError(tr("Zırhlama planı yalnızca masaüstü uygulamasında üretilir."));
      return;
    }

    setQueueingPlan(true);
    try {
      const steps = await ipcGenerateHardeningSteps(hardeningConfig, {
        serverId: activeServer?.id,
        serverType: activeServer?.serverType,
      });

      if (steps.length === 0) {
        setHardeningError(
          tr("Kuyruğa eklenecek en az bir Day-0 zırhlama adımı seçmelisiniz.")
        );
        return;
      }

      if (isHardeningQueued) {
        removeFromQueue(DAY0_RECIPE_ID);
      }

      addToQueue({
        id: DAY0_RECIPE_ID,
        recipeId: DAY0_RECIPE_ID,
        name: tr("İlk Gün Zırhlama (Day-0)"),
        ports: [],
        customSteps: steps,
        sshPortAfter: hardeningConfig.customSshPort,
      });
    } catch (err) {
      setHardeningError(
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setQueueingPlan(false);
    }
  }

  const inputClassName =
    "w-full rounded-[2px] border border-hairline bg-surface px-2.5 py-[7px] font-sans text-[12.5px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        pageId="vault"
        meta={
          <span className="inline-flex items-center gap-1.5">
            <LockIcon size={13} />
            {tr("Anahtar ve parolalar yalnızca bu cihazda, AES-256-GCM ile şifreli saklanır.")}
          </span>
        }
      >
        {!formVisible && (
          <Button size="sm" onClick={() => setServerFormOpen(true)}>
            <PlusIcon size={13} />
            <span>{tr("Yeni Sunucu")}</span>
          </Button>
        )}
      </PageHeader>

      {vaultStatus?.loadError ? (
        <AlertStrip variant="conflict">
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <span className="text-[12.5px] text-ink">
            <span className="font-semibold text-status-err">{tr("Kasa açılamadı.")}</span>{" "}{tr("{0} Kayıtlı sunucularınız silinmedi, ancak bu oturumda gösterilemez ve yeni kayıt yapılamaz. Anahtarlığın kilidini açıp uygulamayı yeniden başlatın.", trBackend(vaultStatus.loadError))}
          </span>
        </AlertStrip>
      ) : vaultStatus && !vaultStatus.keyInKeychain ? (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <span className="text-[12.5px] text-ink">
            {tr("İşletim sistemi anahtarlığı kullanılamadığı için kasa anahtarı kasayla aynı klasörde duruyor. Bu klasörü kopyalayan biri kasayı açabilir.")}
          </span>
        </AlertStrip>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* SOL BÖLÜM: SUNUCU KASASI */}
        <div className="flex flex-col gap-4 xl:col-span-5">
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <ServerIcon size={14} className="text-ink-secondary" />
                  <span>{tr("Kayıtlı sunucular")}</span>
                </span>
              }
              right={<Tag variant="default">{servers.length}</Tag>}
            />
            <PanelBody className="flex flex-col gap-2.5">
              {servers.length === 0 ? (
                <div className="rounded-[2px] border border-hairline bg-surface px-3 py-4 text-center text-[12.5px] text-ink-secondary">
                  {tr("Kasada henüz kayıtlı sunucu yok. Aşağıdaki formdan Ubuntu 22.04/24.04, Debian 12 veya Termux (Android) sunucusu ekleyin.")}
                </div>
              ) : (
                servers.map((srv) => {
                  const isSelected = srv.id === activeServer?.id;
                  const isDeleting = deletingServerId === srv.id;
                  const srvIsTermux = isTermuxServer(srv, inventories[srv.id]);
                  const isBeingEdited = editingServerId === srv.id;
                  return (
                    <div
                      key={srv.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 ${
                        isBeingEdited
                          ? "border-accent bg-accent-soft"
                          : isSelected
                            ? "border-hairline bg-hover"
                            : "border-hairline bg-surface"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Led variant={srv.connected ? "ok" : "warn"} />
                          <span className="font-display text-[14px] font-bold text-ink">
                            {srv.name}
                          </span>
                          {srvIsTermux && <Tag variant="accent">Termux</Tag>}
                          {srv.aapanelApiConfigured && (
                            <Tag variant="ok">aaPanel API</Tag>
                          )}
                          {isSelected && <Tag variant="default">{tr("Aktif")}</Tag>}
                          {isBeingEdited && <Tag variant="warn">{tr("Düzenleniyor")}</Tag>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 tabular-mono text-[11px] text-ink-secondary">
                          <span>
                            {srv.username}@{srv.host}:{srv.port}
                          </span>
                          <span>·</span>
                          <span>{trBackend(srv.osLabel)}</span>
                          <span>·</span>
                          <span>
                            {srv.authKind === "key_file"
                              ? tr("SSH Anahtarı")
                              : tr("Parola")}
                          </span>
                        </div>
                        {srv.sshHostKeyFingerprint && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              title={srv.sshHostKeyFingerprint}
                              className="inline-flex items-center gap-1.5 rounded-[2px] border border-hairline bg-card px-1.5 py-[1px] font-mono text-[10px] text-ink-secondary"
                            >
                              <LockIcon size={10} className="text-status-ok" />
                              <span className="text-ink-muted">SSH Host Key:</span>
                              <span className="tabular-mono font-semibold text-ink">
                                {formatFingerprintShort(srv.sshHostKeyFingerprint)}
                              </span>
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="default"
                          disabled={isSelected || isDeleting}
                          onClick={() => setActiveServerId(srv.id)}
                        >
                          {isSelected ? tr("Seçili") : tr("Seç")}
                        </Button>
                        <Button
                          size="sm"
                          variant={isBeingEdited ? "hard" : "default"}
                          disabled={isDeleting}
                          onClick={() => handleEditServer(srv)}
                        >
                          {tr("Düzenle")}
                        </Button>
                        <Button
                          size="sm"
                          variant="default"
                          disabled={isDeleting}
                          onClick={() => void handleDeleteServer(srv.id)}
                        >
                          {isDeleting ? tr("Siliniyor...") : tr("Sil")}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </PanelBody>
          </Panel>

          {vaultFeedback && (
            <div
              role="status"
              className={`rounded-[2px] border px-2.5 py-2 text-[12.5px] ${
                vaultFeedback.type === "ok"
                  ? "border-status-ok bg-status-ok-soft text-status-ok"
                  : "border-status-err bg-status-err-soft text-status-err"
              }`}
            >
              {vaultFeedback.text}
            </div>
          )}

          {formVisible && (
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <PlusIcon size={14} className="text-ink-secondary" />
                  <span>{isEditing ? tr("Sunucuyu düzenle") : tr("Yeni sunucu ekle")}</span>
                </span>
              }
              right={
                isEditing || servers.length > 0 ? (
                  <Button size="sm" onClick={resetServerForm}>
                    {tr("Vazgeç")}
                  </Button>
                ) : undefined
              }
            />
            <PanelBody>
              <form
                onSubmit={(e) => void handleSaveServer(e)}
                className="flex flex-col gap-3"
              >
                <div className="flex flex-col gap-1">
                  <span className="font-sans text-[11.5px] text-ink-secondary">
                    {tr("Sunucu Tipi")}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "auto", label: tr("Otomatik") },
                        { id: "linux", label: "Linux (Ubuntu/Debian)" },
                        { id: "termux", label: "Termux (Android)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectServerType(opt.id)}
                        aria-pressed={serverType === opt.id}
                        className={`cursor-pointer rounded-[2px] border px-2 py-[7px] text-center font-mono text-[10.5px] font-semibold transition-colors duration-100 ${
                          serverType === opt.id
                            ? opt.id === "termux"
                              ? "border-accent bg-accent-soft text-accent"
                              : "border-hard bg-hover text-ink"
                            : "border-hairline bg-surface text-ink-secondary hover:border-hard"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {serverType === "termux" && (
                    <span className="font-mono text-[10.5px] text-ink-secondary">
                      {tr("Termux varsayılan SSH portu: 8022 · kullanıcı genelde u0_aXXX")}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="vault-srv-name"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("Sunucu Adı")}
                  </label>
                  <input
                    id="vault-srv-name"
                    type="text"
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    placeholder={
                      serverType === "termux"
                        ? tr("Örn. POCO Termux Node")
                        : tr("Örn. Üretim API-01")
                    }
                    className={inputClassName}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="vault-srv-host"
                    className="font-sans text-[11.5px] text-ink-secondary"
                  >
                    {tr("Host / IP Adresi")}
                  </label>
                  <input
                    id="vault-srv-host"
                    type="text"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder={tr("192.168.1.50 veya sunucu.alanadi.com")}
                    className={`${inputClassName} font-mono`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="vault-srv-port"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("SSH Portu")}
                    </label>
                    <input
                      id="vault-srv-port"
                      type="number"
                      min={1}
                      max={65535}
                      value={portInput}
                      onChange={(e) => {
                        setPortTouched(true);
                        setPortInput(e.target.value);
                      }}
                      className={`${inputClassName} tabular-mono`}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="vault-srv-user"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("Kullanıcı Adı")}
                    </label>
                    <input
                      id="vault-srv-user"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={serverType === "termux" ? "u0_aXXX" : "root"}
                      className={`${inputClassName} font-mono`}
                    />
                  </div>
                </div>

                {serverType === "termux" && username.trim() === "root" && (
                  <AlertStrip variant="warn">
                    <AlertIcon size={14} className="shrink-0 text-status-warn" />
                    <span className="text-[11.5px] text-ink">
                      {tr("Termux rootsuz çalışır; kullanıcı adını")}{" "}
                      <span className="font-mono font-semibold">whoami</span>{" "}{tr("çıktısıyla (ör.")}{" "}<span className="font-mono">u0_aXXX</span>{tr(") kontrol edin.")}
                    </span>
                  </AlertStrip>
                )}

                <div className="flex flex-col gap-1">
                  <span className="font-sans text-[11.5px] text-ink-secondary">
                    {tr("Kimlik Doğrulama Türü")}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAuthKind("key_file")}
                      className={`cursor-pointer rounded-[2px] border px-2.5 py-[7px] text-left font-mono text-[11px] font-semibold transition-colors duration-100 ${
                        authKind === "key_file"
                          ? "border-hard bg-hover text-ink"
                          : "border-hairline bg-surface text-ink-secondary hover:border-hard"
                      }`}
                    >
                      {tr("SSH Anahtarı (key_file)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthKind("password")}
                      className={`cursor-pointer rounded-[2px] border px-2.5 py-[7px] text-left font-mono text-[11px] font-semibold transition-colors duration-100 ${
                        authKind === "password"
                          ? "border-hard bg-hover text-ink"
                          : "border-hairline bg-surface text-ink-secondary hover:border-hard"
                      }`}
                    >
                      {tr("Parola (password)")}
                    </button>
                  </div>
                </div>

                {authKind === "key_file" ? (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="vault-srv-keypath"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("SSH Özel Anahtar Dosya Yolu")}
                    </label>
                    <input
                      id="vault-srv-keypath"
                      type="text"
                      value={privateKeyPath}
                      onChange={(e) => setPrivateKeyPath(e.target.value)}
                      placeholder={
                        isEditing && !authKindChangedWhileEditing
                          ? tr("Mevcut bilgi korunacak (değiştirmek için girin)")
                          : "~/.ssh/id_ed25519"
                      }
                      className={`${inputClassName} font-mono`}
                    />
                    {authKindChangedWhileEditing && (
                      <span className="font-mono text-[10.5px] text-status-warn">
                        {tr("Doğrulama türü değişti: yeni SSH anahtar dosya yolu zorunludur.")}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="vault-srv-password"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("SSH Parolası")}
                    </label>
                    <input
                      id="vault-srv-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        isEditing && !authKindChangedWhileEditing
                          ? tr("Mevcut bilgi korunacak (değiştirmek için girin)")
                          : tr("Yerel kasada AES-256-GCM ile şifrelenir")
                      }
                      className={inputClassName}
                    />
                    {authKindChangedWhileEditing && (
                      <span className="font-mono text-[10.5px] text-status-warn">
                        {tr("Doğrulama türü değişti: yeni SSH parolası zorunludur.")}
                      </span>
                    )}
                  </div>
                )}

                {username.trim() !== "root" && serverType !== "termux" && (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="vault-srv-sudo"
                      className="font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("Sudo Parolası (isteğe bağlı)")}
                    </label>
                    <input
                      id="vault-srv-sudo"
                      type="password"
                      autoComplete="off"
                      value={sudoPassword}
                      onChange={(e) => setSudoPassword(e.target.value)}
                      placeholder={
                        sudoPasswordStored && !clearSudoPassword
                          ? tr("Kayıtlı (değiştirmek için girin)")
                          : ""
                      }
                      className={inputClassName}
                    />
                    <span className="text-[11.5px] leading-snug text-ink-muted">
                      {authKind === "password"
                        ? tr("Boş bırakılırsa SSH parolası kullanılır.")
                        : tr("Kullanıcı sudo için parola istiyorsa girin; kasada şifreli saklanır.")}
                    </span>
                    {sudoPasswordStored && !sudoPassword && (
                      <button
                        type="button"
                        onClick={() => setClearSudoPassword((v) => !v)}
                        className="self-start font-sans text-[11.5px] text-accent hover:underline"
                      >
                        {clearSudoPassword
                          ? tr("Kaydedince silinecek (vazgeç)")
                          : tr("Kayıtlı sudo parolasını sil")}
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    disabled={savingServer}
                  >
                    <LockIcon size={13} />
                    <span>
                      {savingServer
                        ? tr("Kasaya Kaydediliyor...")
                        : isEditing
                          ? tr("Değişiklikleri Kaydet")
                          : tr("Sunucuyu Kasaya Kaydet")}
                    </span>
                  </Button>
                </div>
              </form>
            </PanelBody>
          </Panel>
          )}
        </div>

        {/* SAĞ BÖLÜM: İLK GÜN ZIRHLAMA SİHİRBAZI VEYA TERMUX KURULUM PANELİ */}
        <div className="flex flex-col gap-4 xl:col-span-7">
          {isActiveTermux ? (
            <TermuxSetupPanel
              server={activeServer}
              inventory={activeInventory}
            />
          ) : (
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <ShieldIcon size={14} className="text-ink-secondary" />
                  <span>{tr("İlk gün zırhlama")}</span>
                </span>
              }
              right={
                <div className="flex items-center gap-2">
                  {isHardeningQueued && (
                    <Tag variant="ok">{tr("Kuyrukta")}</Tag>
                  )}
                </div>
              }
            />
            <PanelBody className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <CheckboxRow
                  id="hardening-copy-key"
                  checked={copySshKey}
                  onChange={setCopySshKey}
                  title={tr("SSH Açık Anahtarını Kopyala")}
                  description={tr("Belirtilen açık anahtarı ~/.ssh/authorized_keys dosyasına tekrar etmeyecek biçimde ekler.")}
                  badge="authorized_keys"
                />

                {copySshKey && (
                  <div className="rounded-[2px] border border-hairline bg-surface p-3">
                    <label
                      htmlFor="hardening-pubkey-textarea"
                      className="block font-sans text-[11.5px] text-ink-secondary"
                    >
                      {tr("Açık Anahtar İçeriği (.pub)")}
                    </label>
                    <textarea
                      id="hardening-pubkey-textarea"
                      rows={3}
                      value={publicKeyContent}
                      onChange={(e) => setPublicKeyContent(e.target.value)}
                      placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... kullanici@atolye"
                      className="mt-1.5 w-full rounded-[2px] border border-hairline bg-card p-2 font-mono text-[11.5px] text-ink placeholder:text-ink-muted focus:border-hard focus:outline-none"
                    />
                  </div>
                )}

                <CheckboxRow
                  id="hardening-root-login"
                  checked={disableRootLogin}
                  onChange={setDisableRootLogin}
                  title={tr("Root Girişini Kısıtla")}
                  description={
                    connectsAsRoot
                      ? tr("Root parolasıyla girişi kapatır. Bu sunucuya root ile bağlandığınız için anahtarla giriş açık kalır.")
                      : tr("Root kullanıcısının SSH üzerinden doğrudan oturum açmasını engeller.")
                  }
                  badge={
                    connectsAsRoot
                      ? "PermitRootLogin prohibit-password"
                      : "PermitRootLogin no"
                  }
                />

                <CheckboxRow
                  id="hardening-password-auth"
                  checked={disablePasswordAuth}
                  onChange={setDisablePasswordAuth}
                  title={tr("Parola ile SSH Girişini Kapat")}
                  description={tr("PasswordAuthentication ve etkileşimli parola girişini kapatır; yalnızca SSH anahtarı kabul edilir.")}
                  badge="Anahtar zorunlu"
                />

                {connectsWithPassword &&
                  (disablePasswordAuth ||
                    (disableRootLogin && connectsAsRoot)) && (
                  <div className="flex items-center gap-2 rounded-[2px] border border-status-warn bg-status-warn-soft px-3 py-2 text-[11.5px] text-status-warn">
                    <AlertIcon size={14} className="shrink-0" />
                    <span>
                      {tr("Bu sunucuya parolayla bağlanıyorsunuz. Parola veya root kısıtlaması uygulanmadan önce sunucu kaydını SSH anahtarı kullanacak şekilde düzenleyin.")}
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
                  <CheckboxRow
                    id="hardening-custom-port"
                    checked={useCustomSshPort}
                    onChange={setUseCustomSshPort}
                    title={tr("Özel SSH Portu Ata")}
                    description={tr("SSH'ı farklı bir porta taşır. Yeni portla giriş doğrulanınca sunucu kaydı da güncellenir.")}
                    badge={
                      useCustomSshPort
                        ? `Port ${customSshPortInput || "2222"}`
                        : tr("Mevcut {0}", activeServerPort ?? 22)
                    }
                  />
                  {useCustomSshPort && (
                    <div className="flex flex-wrap items-center gap-3 pl-7">
                      <label
                        htmlFor="hardening-ssh-port-input"
                        className="font-mono text-[11px] text-ink-secondary"
                      >
                        {tr("Hedef SSH Portu:")}
                      </label>
                      <input
                        id="hardening-ssh-port-input"
                        type="number"
                        min={1}
                        max={65535}
                        value={customSshPortInput}
                        onChange={(e) => setCustomSshPortInput(e.target.value)}
                        className="w-28 rounded-[2px] border border-hairline bg-card px-2.5 py-1 tabular-mono text-[12px] text-ink focus:border-hard focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 rounded-[2px] border border-hairline bg-surface p-3">
                  <CheckboxRow
                    id="hardening-ufw"
                    checked={enableUfw}
                    onChange={setEnableUfw}
                    title={tr("UFW Güvenlik Duvarı Varsayılan Kuralları")}
                    description={tr("Gelen tüm trafiği varsayılan olarak engeller; yalnızca etkin SSH portu ve aşağıdaki izinli portları açar.")}
                    badge="UFW"
                  />
                  {enableUfw && (
                    <div className="flex flex-col gap-1.5 pl-7">
                      <label
                        htmlFor="hardening-ufw-ports"
                        className="font-mono text-[11px] text-ink-secondary"
                      >
                        {tr("İzinli Ek TCP Portları (virgülle ayırın):")}
                      </label>
                      <input
                        id="hardening-ufw-ports"
                        type="text"
                        value={ufwPortsInput}
                        onChange={(e) => setUfwPortsInput(e.target.value)}
                        placeholder="80, 443"
                        className="w-full rounded-[2px] border border-hairline bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink focus:border-hard focus:outline-none"
                      />
                      <span className="font-mono text-[10.5px] text-ink-muted">
                        {tr("Aktif SSH portu ({0}/tcp) kilitlenmeyi önlemek için otomatik olarak izin listesine eklenir.", hardeningConfig.customSshPort ?? activeServerPort ?? 22)}
                      </span>
                    </div>
                  )}
                </div>

                <CheckboxRow
                  id="hardening-fail2ban"
                  checked={enableFail2ban}
                  onChange={setEnableFail2ban}
                  title={tr("Fail2ban Kurulumu")}
                  description={tr("SSH koruma kuralını (jail) kurar ve tekrarlayan başarısız oturum denemelerini engeller.")}
                  badge="fail2ban"
                />

                <CheckboxRow
                  id="hardening-unattended"
                  checked={enableUnattendedUpgrades}
                  onChange={setEnableUnattendedUpgrades}
                  title={tr("Otomatik Güvenlik Güncellemeleri")}
                  description={tr("Ubuntu/Debian güvenlik deposu yamalarını arka planda otomatik uygular.")}
                  badge="unattended-upgrades"
                />
              </div>

              {/* İdempotent Komut Ön İzlemesi */}
              <div className="rounded-[2px] border border-hairline bg-surface p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
                  <span className="font-sans text-[11.5px] font-semibold text-ink-secondary">
                    {tr("Üretilecek idempotent komut planı")}
                  </span>
                  <Tag variant="default">{tr("{0} adım", previewSteps.length)}</Tag>
                </div>
                <p className="mt-2 text-[12px] leading-snug text-ink-secondary">
                  {tr("SSH veya güvenlik duvarı değişirse ForgeSSH yeni ayarlarla ikinci bir giriş dener. Giriş başarısız olursa eski ayarlar geri yüklenir; bağlantı koparsa sunucu bunu 5 dakika içinde kendisi yapar.")}
                </p>
                {previewSteps.length === 0 ? (
                  <p className="mt-2 text-[12px] text-ink-muted">
                    {previewError ??
                      (isTauriRuntime()
                        ? tr("Ön izleme için bir sunucu ve en az bir zırhlama kuralı seçin.")
                        : tr("Ön izleme yalnızca masaüstü uygulamasında üretilir."))}
                  </p>
                ) : (
                  <ol className="mt-2 flex flex-col gap-1.5">
                    {previewSteps.map((step, index) => (
                      <li
                        key={`${index}-${step}`}
                        className="flex items-start gap-2 font-mono text-[11px] leading-relaxed text-ink"
                      >
                        <span className="shrink-0 tabular-mono text-ink-muted">
                          {String(index + 1).padStart(2, "0")}.
                        </span>
                        <span className="whitespace-pre-wrap break-all text-ink-secondary">
                          {step}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {hardeningError && (
                <div className="rounded-[2px] border border-status-err bg-status-err-soft px-3 py-2 text-[12px] text-status-err">
                  {hardeningError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                <div className="text-[11.5px] text-ink-secondary">
                  {tr("Hedef Sunucu:")}{" "}
                  <span className="font-mono font-semibold text-ink">
                    {activeServer ? activeServer.name : tr("Seçilmedi")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isHardeningQueued && (
                    <Button
                      variant="default"
                      onClick={() => setActivePage("queue")}
                    >
                      <QueueIcon size={13} />
                      <span>{tr("Kuyruğu Aç (04)")}</span>
                      <ArrowRightIcon size={13} />
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={queueingPlan}
                    onClick={() => void handleQueueHardening()}
                  >
                    <ShieldIcon size={13} />
                    <span>
                      {queueingPlan
                        ? tr("Adımlar Üretiliyor...")
                        : isHardeningQueued
                          ? tr("Zırhlama Planını Kuyrukta Güncelle")
                          : tr("Zırhlama Planını Kuyruğa Ekle")}
                    </span>
                  </Button>
                </div>
              </div>
            </PanelBody>
          </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
