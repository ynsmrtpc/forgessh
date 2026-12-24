import { PageHeader } from "../components/layout/PageHeader";
import { useEffect, useMemo, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
  CheckIcon,
  LayersIcon,
  LockIcon,
  Panel,
  PanelBody,
  PanelHeader,
  PlusIcon,
  Led,
  Tag,
} from "../components/ui";
import { isTauriRuntime } from "../lib/ipc";
import { isTermuxServer } from "../lib/platform";
import type { RecipeSpec, StackProfile } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { tr, trBackend } from "../lib/tr";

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
      setFormError(tr("Profil adı boş bırakılamaz."));
      return;
    }
    if (selectedRecipeIds.length === 0) {
      setFormError(tr("En az bir paket reçetesi seçmelisiniz."));
      return;
    }

    const newProfile: StackProfile = {
      id: createProfileId(trimmedName),
      name: trimmedName,
      description:
        trimmedDesc ||
        tr("{0} reçeteden oluşan özel yığın profili.", selectedRecipeIds.length),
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
        reason: tr("Yığın profili: {0}", profile.builtIn ? tr(profile.name) : profile.name),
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
      <PageHeader
        pageId="profiles"
        meta={
          !server ? (
            <span>{tr("Kasa üzerinden sunucu seçin")}</span>
          ) : !inventory ? (
            <span>{tr("Envanter bekleniyor")}</span>
          ) : undefined
        }
      >
          <Button
            size="sm"
            onClick={() => {
              setFormError(null);
              setIsCreatorOpen((prev) => !prev);
            }}
          >
            <PlusIcon size={13} />
            <span>{isCreatorOpen ? tr("Formu Kapat") : tr("Yeni Profil Oluştur")}</span>
          </Button>
      </PageHeader>

      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">{tr("Linux Yığın Profilleri Kilitli:")}</span>{" "}
            <span className="text-ink-secondary">
              {tr("Docker, UFW ve Fail2ban içeren Linux profilleri Termux (Android) hedefinde uygulanamaz.")}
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
              {tr("Tekrar Dene")}
            </Button>
          }
        >
          <AlertIcon size={15} className="shrink-0 text-status-err" />
          <div className="min-w-0 text-[12.5px] text-ink">
            <span className="font-semibold text-status-err">
              {tr("Paket Reçeteleri Yüklenemedi:")}
            </span>{" "}
            <span className="font-mono text-[12px] text-ink-secondary">
              {trBackend(recipesError)}
            </span>
          </div>
        </AlertStrip>
      )}

      {isCreatorOpen && (
        <Panel>
          <PanelHeader
            title={
              <span className="inline-flex items-center gap-2">
                <PlusIcon size={14} className="text-accent" />
                <span>{tr("Yeni yığın profili oluştur")}</span>
              </span>
            }
            right={
              <Tag variant="accent">
                {tr("{0} paket seçili", selectedRecipeIds.length)}
              </Tag>
            }
          />
          <form onSubmit={handleCreateProfile}>
            <PanelBody className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="font-sans text-[11.5px] text-ink-muted">
                    {tr("Profil adı *")}
                  </span>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => {
                      setFormError(null);
                      setProfileName(e.target.value);
                    }}
                    placeholder={tr("Örn: Standart VPS Başlangıcım")}
                    className="rounded-[2px] border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-sans text-[11.5px] text-ink-muted">
                    {tr("Açıklama")}
                  </span>
                  <input
                    type="text"
                    value={profileDesc}
                    onChange={(e) => setProfileDesc(e.target.value)}
                    placeholder={tr("Örn: Docker + ters vekil + güvenlik duvarı temel paketi")}
                    className="rounded-[2px] border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-sans text-[11.5px] text-ink-muted">
                    {tr("Reçete kataloğundan paket seçimi ({0} mevcut)", recipes.length)}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {tr("Tahmini min. RAM: {0} MB", selectedRamTotal)}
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
                              {tr(recipe.name)}
                            </span>
                            {installedOnServer && (
                              <span className="shrink-0 font-sans text-[11.5px] text-status-ok">
                                {tr("Kurulu")}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] tabular-nums text-ink-muted">
                            <span>{tr(recipe.category)}</span>
                            <span>·</span>
                            <span>
                              {recipe.ports.length > 0
                                ? `Port ${recipe.ports.join(", ")}`
                                : tr("Port yok")}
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
                {tr("Oluşturulan profil mevcut sunucu envanterini sıfırlamaz; diff hesabıyla çalışır.")}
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
                  {tr("İptal")}
                </Button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-accent bg-accent px-3 py-1.5 font-sans text-[11.5px] font-medium text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  <CheckIcon size={12} />
                  <span>{tr("Profili Kaydet")}</span>
                </button>
              </div>
            </div>
          </form>
        </Panel>
      )}

      {profiles.length === 0 ? (
        <Panel>
          <PanelBody className="flex flex-col items-start gap-3 py-6">
            <div className="font-sans text-[11.5px] text-ink-muted">
              {tr("Kayıtlı profil bulunamadı")}
            </div>
            <p className="text-[13px] text-ink-secondary">
              {tr("Tekrar kullanılabilir sunucu kurulum şablonları oluşturmak için yukarıdaki \"Yeni Profil Oluştur\" düğmesini kullanın.")}
            </p>
            <Button size="sm" onClick={() => setIsCreatorOpen(true)}>
              {tr("İlk Profili Oluştur")}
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
                        <span>{profile.builtIn ? tr(profile.name) : profile.name}</span>
                      </span>
                    }
                    right={
                      <div className="flex items-center gap-2">
                        {profile.builtIn ? (
                          <span className="text-[12px] text-ink-muted">
                            {tr("Yerleşik")}
                          </span>
                        ) : (
                          <>
                            <span className="text-[12px] text-ink-muted">{tr("Özel")}</span>
                            <button
                              type="button"
                              onClick={() => deleteStackProfile(profile.id)}
                              className="rounded-[2px] border border-hairline bg-surface px-2 py-0.5 font-sans text-[11.5px] text-accent transition-colors hover:border-accent"
                            >
                              {tr("Sil")}
                            </button>
                          </>
                        )}
                      </div>
                    }
                  />

                  <PanelBody className="flex flex-col gap-3">
                    <p className="text-[13px] text-ink-secondary">
                      {profile.builtIn ? tr(profile.description) : profile.description}
                    </p>

                    <div className="flex flex-col divide-y divide-hairline border-y border-hairline">
                      {diffEntries.map((entry) => (
                        <div
                          key={entry.recipeId}
                          className="flex flex-wrap items-center justify-between gap-2 py-[7px]"
                        >
                            <div className="flex min-w-0 items-baseline gap-2.5">
                              <span className="truncate text-[12.5px] font-medium text-ink">
                                {tr(entry.name)}
                              </span>
                              <span className="font-mono text-[10.5px] tabular-nums text-ink-muted">
                                {entry.ports.length > 0
                                  ? `Port ${entry.ports.join(", ")}`
                                  : ""}
                              </span>
                            </div>

                          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-secondary">
                            <Led
                              variant={
                                entry.installed
                                  ? "ok"
                                  : entry.queued
                                    ? "warn"
                                    : "accent"
                              }
                            />
                            {entry.installed
                              ? tr("Kurulu")
                              : entry.queued
                                ? tr("Kuyrukta")
                                : tr("Eksik")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </PanelBody>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 px-[14px] pb-[14px]">
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {allInstalled
                      ? tr("Sunucu profil ile tam uyumlu")
                      : tr("Ek kaynak: ~{0} MB RAM", missingRamMb)}
                  </span>

                  {blockedOnTermux ? (
                    <Button size="sm" disabled>
                      <LockIcon size={12} />
                      {tr("Termux Desteklemiyor")}
                    </Button>
                  ) : allInstalled ? (
                    <Button size="sm" disabled>
                      {tr("Tüm Paketler Kurulu")}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        handleEnqueueMissing(profile, missingEntries)
                      }
                    >
                      <PlusIcon size={13} className="text-accent" />
                      <span>
                        {tr("{0} Eksik Paketi Kuyruğa Ekle", missingEntries.length)}
                      </span>
                    </Button>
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
