import { useEffect, useMemo, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  ArrowRightIcon,
  Button,
  CheckIcon,
  LayersIcon,
  LockIcon,
  PackageIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  QueueIcon,
  Tag,
} from "../components/ui";
import { isTauriRuntime } from "../lib/ipc";
import { isTermuxServer } from "../lib/platform";
import type { RecipeSpec, StackProfile } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

interface DiffEntry {
  recipeId: string;
  recipe?: RecipeSpec;
  name: string;
  ports: number[];
  minRamMb: number;
  installed: boolean;
  queued: boolean;
}

function createProfileId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `custom-${slug || "profil"}-${suffix}`;
}

export function ProfilesPage() {
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const recipes = useAppStore((s) => s.recipes);
  const recipesLoading = useAppStore((s) => s.recipesLoading);
  const recipesError = useAppStore((s) => s.recipesError);
  const loadRecipes = useAppStore((s) => s.loadRecipes);
  const profiles = useAppStore((s) => s.profiles);

  useEffect(() => {
    if (
      isTauriRuntime() &&
      recipes.length === 0 &&
      !recipesLoading &&
      !recipesError
    ) {
      void loadRecipes();
    }
  }, [recipes.length, recipesLoading, recipesError, loadRecipes]);
  const queue = useAppStore((s) => s.queue);
  const addToQueue = useAppStore((s) => s.addToQueue);
  const addStackProfile = useAppStore((s) => s.addStackProfile);
  const deleteStackProfile = useAppStore((s) => s.deleteStackProfile);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileDesc, setProfileDesc] = useState("");
  const [selectedRecipeIds, setSelectedRecipeIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const server =
    servers.find((item) => item.id === activeServerId) ?? servers[0];
  const inventory = server ? inventories[server.id] : undefined;
  const isTermux = isTermuxServer(server, inventory);

  const recipeMap = useMemo(() => {
    const map = new Map<string, RecipeSpec>();
    for (const r of recipes) {
      map.set(r.id, r);
    }
    return map;
  }, [recipes]);

  const installedIds = useMemo(
    () => new Set((inventory?.installedSoftware ?? []).map((sw) => sw.recipeId)),
    [inventory]
  );

  const queuedIds = useMemo(
    () => new Set(queue.map((item) => item.recipeId)),
    [queue]
  );

  const toggleRecipeSelection = (recipeId: string) => {
    setFormError(null);
    setSelectedRecipeIds((prev) =>
      prev.includes(recipeId)
        ? prev.filter((id) => id !== recipeId)
        : [...prev, recipeId]
    );
  };

  const resetForm = () => {
    setProfileName("");
    setProfileDesc("");
    setSelectedRecipeIds([]);
    setFormError(null);
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = profileName.trim();
    const trimmedDesc = profileDesc.trim();

    if (!trimmedName) {
      setFormError("Profil adı boş bırakılamaz.");
      return;
    }
    if (selectedRecipeIds.length === 0) {
      setFormError("En az bir paket reçetesi seçmelisiniz.");
      return;
    }

    const newProfile: StackProfile = {
      id: createProfileId(trimmedName),
      name: trimmedName,
      description:
        trimmedDesc ||
        `${selectedRecipeIds.length} reçeteden oluşan özel yığın profili.`,
      recipeIds: selectedRecipeIds,
      builtIn: false,
    };

    addStackProfile(newProfile);
    resetForm();
    setIsCreatorOpen(false);
  };

  const handleEnqueueMissing = (
    profile: StackProfile,
    missingEntries: DiffEntry[]
  ) => {
    for (const entry of missingEntries) {
      addToQueue({
        id: `${entry.recipeId}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        recipeId: entry.recipeId,
        name: entry.name,
        ports: entry.ports,
        reason: `Yığın profili: ${profile.name}`,
      });
    }
  };

  const selectedRamTotal = useMemo(() => {
    return selectedRecipeIds.reduce((sum, id) => {
      const r = recipeMap.get(id);
      return sum + (r?.min_ram_mb ?? 0);
    }, 0);
  }, [selectedRecipeIds, recipeMap]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            03 / YIĞIN PROFİLLERİ
          </div>
          <h1 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
            Yığın Profilleri &amp; Canlı Fark Motoru
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {server ? (
            <Tag variant="default">AKTİF SUNUCU: {server.name}</Tag>
          ) : (
            <Tag variant="warn">SUNUCU SEÇİLMEDİ</Tag>
          )}
          <Tag variant={inventory ? "ok" : "default"}>
            {inventory
              ? `${installedIds.size} KURULU PAKET`
              : "ENVANTER BEKLENİYOR"}
          </Tag>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsCreatorOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-accent bg-accent px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent-ink transition-colors hover:bg-accent-hover"
          >
            <PlusIcon size={13} />
            <span>{isCreatorOpen ? "Formu Kapat" : "Yeni Profil Oluştur"}</span>
          </button>
        </div>
      </div>

      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">Linux Yığın Profilleri Kilitli:</span>{" "}
            <span className="text-ink-secondary">
              Docker, UFW ve Fail2ban içeren Linux profilleri Termux (Android)
              hedefinde uygulanamaz.
            </span>
          </div>
        </AlertStrip>
      )}

      {recipesError && (
        <AlertStrip
          variant="conflict"
          right={
            <Button
              size="sm"
              variant="default"
              disabled={recipesLoading}
              onClick={() => void loadRecipes()}
            >
              Tekrar Dene
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold text-status-err">
              Paket Reçeteleri Yüklenemedi:
            </span>{" "}
            <span className="font-mono text-[12px] text-ink-secondary">
              {recipesError}
            </span>
          </div>
        </AlertStrip>
      )}

      <Panel>
        <PanelBody className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary">
            <span>HEDEF ENVANTER:</span>
            {server ? (
              <span className="text-ink">
                {server.name} ({inventory?.osPrettyName ?? server.osLabel} ·{" "}
                {server.arch})
              </span>
            ) : (
              <span className="text-ink-muted">Kasa üzerinden sunucu seçin</span>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-ink-muted">
            <span>KAYITLI PROFİL: {profiles.length}</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => setActivePage("queue")}
              className="inline-flex items-center gap-1 text-accent hover:underline"
            >
              <QueueIcon size={12} />
              <span>KUYRUK [{queue.length}]</span>
              <ArrowRightIcon size={11} />
            </button>
          </div>
        </PanelBody>
      </Panel>

      {isCreatorOpen && (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <PlusIcon size={14} className="text-accent" />
                <span>YENİ YIĞIN PROFİLİ OLUŞTUR</span>
              </span>
            }
            right={
              <Tag variant="accent">
                {selectedRecipeIds.length} PAKET SEÇİLİ
              </Tag>
            }
          />
          <form onSubmit={handleCreateProfile}>
            <PanelBody className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
                    PROFİL ADI *
                  </span>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => {
                      setFormError(null);
                      setProfileName(e.target.value);
                    }}
                    placeholder="Örn: Standart VPS Başlangıcım"
                    className="rounded-[2px] border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
                    AÇIKLAMA
                  </span>
                  <input
                    type="text"
                    value={profileDesc}
                    onChange={(e) => setProfileDesc(e.target.value)}
                    placeholder="Örn: Docker + ters vekil + güvenlik duvarı temel paketi"
                    className="rounded-[2px] border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
                    REÇETE KATALOĞUNDAN PAKET SEÇİMİ ({recipes.length} MEVCUT)
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    TAHMİNİ MİN. RAM: {selectedRamTotal} MB
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {recipes.map((recipe) => {
                    const checked = selectedRecipeIds.includes(recipe.id);
                    const installedOnServer = installedIds.has(recipe.id);

                    return (
                      <label
                        key={recipe.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-[2px] border p-2.5 transition-colors ${
                          checked
                            ? "border-accent bg-surface"
                            : "border-hairline bg-transparent hover:border-ink-muted"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRecipeSelection(recipe.id)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                            checked
                              ? "border-accent bg-accent text-accent-ink"
                              : "border-hairline bg-surface text-transparent"
                          }`}
                        >
                          <CheckIcon size={11} />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-medium text-ink">
                              {recipe.name}
                            </span>
                            {installedOnServer && (
                              <span className="shrink-0 font-mono text-[10px] uppercase text-status-ok">
                                KURULU
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] tabular-nums text-ink-muted">
                            <span>{recipe.category}</span>
                            <span>·</span>
                            <span>
                              {recipe.ports.length > 0
                                ? `PORT ${recipe.ports.join(", ")}`
                                : "PORT YOK"}
                            </span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <div className="flex items-center gap-2 rounded-[2px] border border-accent bg-surface px-3 py-2 font-mono text-[11px] text-accent">
                  <AlertIcon size={14} />
                  <span>{formError}</span>
                </div>
              )}
            </PanelBody>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-[14px] py-[10px]">
              <span className="font-mono text-[11px] text-ink-muted">
                Oluşturulan profil mevcut sunucu envanterini sıfırlamaz; diff
                hesabıyla çalışır.
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    resetForm();
                    setIsCreatorOpen(false);
                  }}
                >
                  İptal
                </Button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-accent bg-accent px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  <CheckIcon size={12} />
                  <span>Profili Kaydet</span>
                </button>
              </div>
            </div>
          </form>
        </Panel>
      )}

      {profiles.length === 0 ? (
        <Panel>
          <PanelBody className="flex flex-col items-start gap-3 py-6">
            <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
              KAYITLI PROFİL BULUNAMADI
            </div>
            <p className="text-[13px] text-ink-secondary">
              Tekrar kullanılabilir sunucu kurulum şablonları oluşturmak için
              yukarıdaki &quot;Yeni Profil Oluştur&quot; düğmesini kullanın.
            </p>
            <Button size="sm" onClick={() => setIsCreatorOpen(true)}>
              İlk Profili Oluştur
            </Button>
          </PanelBody>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {profiles.map((profile) => {
            const diffEntries: DiffEntry[] = profile.recipeIds.map(
              (recipeId) => {
                const recipe = recipeMap.get(recipeId);
                return {
                  recipeId,
                  recipe,
                  name: recipe?.name ?? recipeId,
                  ports: recipe?.ports ?? [],
                  minRamMb: recipe?.min_ram_mb ?? 0,
                  installed: installedIds.has(recipeId),
                  queued: queuedIds.has(recipeId),
                };
              }
            );

            const installedCount = diffEntries.filter(
              (entry) => entry.installed
            ).length;
            const missingEntries = diffEntries.filter(
              (entry) => !entry.installed
            );
            const missingRamMb = missingEntries.reduce(
              (sum, entry) => sum + entry.minRamMb,
              0
            );
            const allInstalled =
              diffEntries.length > 0 && missingEntries.length === 0;
            const isLinuxOnlyProfile =
              profile.platform === "linux" || !profile.platform;
            const blockedOnTermux = isTermux && isLinuxOnlyProfile;

            return (
              <Panel
                key={profile.id}
                className="flex flex-col justify-between"
              >
                <div>
                  <PanelHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <LayersIcon size={14} className="text-ink-secondary" />
                        <span>{profile.name}</span>
                      </span>
                    }
                    right={
                      <div className="flex items-center gap-2">
                        {isLinuxOnlyProfile && (
                          <Tag variant="default">LINUX</Tag>
                        )}
                        {profile.builtIn ? (
                          <Tag variant="default">
                            <span className="inline-flex items-center gap-1">
                              <LockIcon size={10} />
                              <span>YERLEŞİK</span>
                            </span>
                          </Tag>
                        ) : (
                          <>
                            <Tag variant="warn">ÖZEL PROFİL</Tag>
                            <button
                              type="button"
                              onClick={() => deleteStackProfile(profile.id)}
                              className="rounded-[2px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-accent transition-colors hover:border-accent"
                            >
                              Sil
                            </button>
                          </>
                        )}
                      </div>
                    }
                  />

                  <PanelBody className="flex flex-col gap-3">
                    <p className="text-[13px] text-ink-secondary">
                      {profile.description}
                    </p>

                    <div className="grid grid-cols-3 gap-2 rounded-[2px] border border-hairline bg-surface p-2 font-mono text-[11px] tabular-nums">
                      <div className="flex flex-col">
                        <span className="text-[10px] text-ink-muted">
                          TOPLAM PAKET
                        </span>
                        <span className="font-semibold text-ink">
                          {diffEntries.length}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] text-ink-muted">
                          KURULU (ATLA)
                        </span>
                        <span className="font-semibold text-status-ok">
                          {installedCount}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] text-ink-muted">
                          EKSİK (EKLE)
                        </span>
                        <span
                          className={`font-semibold ${
                            missingEntries.length > 0
                              ? "text-accent"
                              : "text-ink-muted"
                          }`}
                        >
                          {missingEntries.length}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col divide-y divide-hairline rounded-[2px] border border-hairline">
                      {diffEntries.map((entry) => (
                        <div
                          key={entry.recipeId}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <PackageIcon
                              size={13}
                              className="shrink-0 text-ink-muted"
                            />
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-[12.5px] font-medium text-ink">
                                {entry.name}
                              </span>
                              <span className="font-mono text-[10.5px] tabular-nums text-ink-muted">
                                {entry.recipeId}
                                {entry.ports.length > 0
                                  ? ` · PORT ${entry.ports.join(", ")}`
                                  : ""}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {!entry.installed && entry.queued && (
                              <span className="font-mono text-[10px] uppercase text-status-warn">
                                KUYRUKTA
                              </span>
                            )}
                            {entry.installed ? (
                              <Tag variant="ok">KURULU (ATLANACAK)</Tag>
                            ) : (
                              <Tag variant="accent">EKSİK (EKLENECEK)</Tag>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </PanelBody>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-[14px] py-[10px]">
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {allInstalled
                      ? "Sunucu profil ile tam uyumlu"
                      : `Ek kaynak: ~${missingRamMb} MB RAM`}
                  </span>

                  {blockedOnTermux ? (
                    <Button size="sm" disabled>
                      <LockIcon size={12} />
                      Termux Desteklemiyor
                    </Button>
                  ) : allInstalled ? (
                    <Button size="sm" disabled>
                      Tüm Paketler Kurulu
                    </Button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleEnqueueMissing(profile, missingEntries)
                      }
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-accent bg-accent px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-accent-ink transition-colors hover:bg-accent-hover"
                    >
                      <QueueIcon size={12} />
                      <span>
                        Yalnızca Eksikleri Kuyruğa Ekle ({missingEntries.length}
                        )
                      </span>
                    </button>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
