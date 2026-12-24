import { PageHeader } from "../components/layout/PageHeader";
import { useEffect, useMemo, useState } from "react";
import {
  AlertIcon,
  AlertStrip,
  Button,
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
import { isRecipeCompatibleWithTermux, isTermuxServer } from "../lib/platform";
import type {
  QueueItem,
  RecipeSpec,
  ServerInventory,
} from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { localeTag, tr, trBackend } from "../lib/tr";

/** Hiçbir reçetenin kategorisi olamayacak bir değer; görünen adı dile göre yazılır. */
const ALL_CATEGORIES = "";

interface RecipePortConflict {
  port: number;
  sources: string[];
}

function getEffectiveQueuePorts(item: QueueItem): number[] {
  return item.ports.map((port) => item.portOverrides?.[port] ?? port);
}

function findRecipePortConflicts(
  recipe: RecipeSpec,
  inventory: ServerInventory | undefined,
  queue: QueueItem[]
): RecipePortConflict[] {
  if (recipe.ports.length === 0) return [];

  const otherQueueItems = queue.filter((item) => item.recipeId !== recipe.id);
  const conflicts: RecipePortConflict[] = [];

  for (const port of recipe.ports) {
    const sources: string[] = [];

    if (inventory) {
      for (const lp of inventory.listeningPorts) {
        if (lp.port === port) {
          sources.push(tr("Sunucu ({0})", lp.process));
        }
      }
    }

    for (const qItem of otherQueueItems) {
      if (getEffectiveQueuePorts(qItem).includes(port)) {
        sources.push(tr("Kuyruk ({0})", qItem.name));
      }
    }

    if (sources.length > 0) {
      conflicts.push({ port, sources });
    }
  }

  return conflicts;
}

function formatConflictMessage(conflicts: RecipePortConflict[]): string {
  return conflicts
    .map((c) => `Port ${c.port}: ${c.sources.join(", ")}`)
    .join(" · ");
}

export function CatalogPage() {
  const recipes = useAppStore((s) => s.recipes);
  const recipesLoading = useAppStore((s) => s.recipesLoading);
  const recipesError = useAppStore((s) => s.recipesError);
  const loadRecipes = useAppStore((s) => s.loadRecipes);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const inventories = useAppStore((s) => s.inventories);
  const queue = useAppStore((s) => s.queue);
  const addToQueue = useAppStore((s) => s.addToQueue);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const setActivePage = useAppStore((s) => s.setActivePage);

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

  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const activeServer =
    servers.find((item) => item.id === activeServerId) ?? servers[0];
  const activeInventory = activeServer
    ? inventories[activeServer.id]
    : undefined;
  const isTermux = isTermuxServer(activeServer, activeInventory);

  const categories = useMemo(() => {
    const unique: string[] = [];
    for (const recipe of recipes) {
      if (recipe.category && !unique.includes(recipe.category)) {
        unique.push(recipe.category);
      }
    }
    return [ALL_CATEGORIES, ...unique];
  }, [recipes]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { [ALL_CATEGORIES]: recipes.length };
    for (const recipe of recipes) {
      counts[recipe.category] = (counts[recipe.category] ?? 0) + 1;
    }
    return counts;
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase(localeTag());

    return recipes.filter((recipe) => {
      if (
        selectedCategory !== ALL_CATEGORIES &&
        recipe.category !== selectedCategory
      ) {
        return false;
      }

      if (!normalizedQuery) return true;

      const haystack = [
        recipe.id,
        recipe.name,
        tr(recipe.name),
        tr(recipe.category),
        tr(recipe.description),
        recipe.ports.join(" "),
        recipe.supported_os.join(" "),
      ]
        .join(" ")
        .toLocaleLowerCase(localeTag());

      return haystack.includes(normalizedQuery);
    });
  }, [recipes, selectedCategory, searchQuery]);

  const handleEnqueue = (recipe: RecipeSpec) => {
    addToQueue({
      id: `q-${recipe.id}`,
      recipeId: recipe.id,
      name: tr(recipe.name),
      ports: recipe.ports,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader pageId="catalog">
          <Button size="sm" onClick={() => setActivePage("queue")}>
            <QueueIcon size={13} />
            {tr("Kuyruğu Gör ({0})", queue.length)}
          </Button>
      </PageHeader>

      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">{tr("Termux Paket Modu (pkg):")}</span>{" "}
            <span className="text-ink-secondary">
              Ubuntu/Debian <span className="font-mono">apt</span>{" "}{tr("ve")}{" "}
              <span className="font-mono">systemd</span>{" "}{tr("gerektiren reçeteler")}{" "}
              <span className="font-mono">{tr("Sadece Linux")}</span>{" "}{tr("olarak kilitlenir. Termux paketlerini Canlı Terminal üzerinden")}{" "}
              <span className="font-mono">pkg install</span>{" "}{tr("ile kurabilirsiniz.")}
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

      <Panel>
        <PanelBody className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <label htmlFor="catalog-search" className="sr-only">
                {tr("Paket ara")}
              </label>
              <input
                id="catalog-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr("Paket, kategori veya port ara")}
                className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-1.5 font-sans text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-sans tabular-nums text-[11.5px] text-ink-muted">
                {tr("{0} / {1} reçete", filteredRecipes.length, recipes.length)}
              </span>
              {(searchQuery.trim() !== "" || selectedCategory !== ALL_CATEGORIES) && (
                <Button
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory(ALL_CATEGORIES);
                  }}
                >
                  {tr("Sıfırla")}
                </Button>
              )}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-hairline pt-3"
            role="tablist"
            aria-label={tr("Paket kategorileri")}
          >
            {categories.map((category) => {
              const isSelected = selectedCategory === category;
              const count = categoryCounts[category] ?? 0;

              return (
                <Button
                  key={category}
                  size="sm"
                  variant={isSelected ? "hard" : "quiet"}
                  onClick={() => setSelectedCategory(category)}
                >
                  <span>{category === ALL_CATEGORIES ? tr("Tümü") : tr(category)}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-70">
                    {count}
                  </span>
                </Button>
              );
            })}
          </div>
        </PanelBody>
      </Panel>

      {recipesLoading && recipes.length === 0 ? (
        <Panel>
          <PanelBody className="py-8 text-center font-mono text-[12px] text-ink-muted">
            {tr("YAML reçeteleri yükleniyor...")}
          </PanelBody>
        </Panel>
      ) : filteredRecipes.length === 0 ? (
        <Panel>
          <PanelBody className="flex flex-col items-start gap-3 py-6">
            <div className="font-sans text-[11.5px] text-ink-muted">
              {tr("Sonuç bulunamadı")}
            </div>
            <p className="text-[13px] text-ink-secondary">
              {tr("Seçili kategori veya arama terimiyle eşleşen bir YAML reçetesi yok.")}
            </p>
            <Button
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory(ALL_CATEGORIES);
              }}
            >
              {tr("Tüm Reçeteleri Göster")}
            </Button>
          </PanelBody>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredRecipes.map((recipe) => {
            const installedMatch = activeInventory?.installedSoftware.find(
              (sw) =>
                sw.recipeId === recipe.id ||
                sw.name.toLocaleLowerCase(localeTag()) ===
                  recipe.name.toLocaleLowerCase(localeTag())
            );
            const queuedItem = queue.find(
              (item) => item.recipeId === recipe.id
            );
            const isQueued = Boolean(queuedItem);
            const linuxOnlyLocked =
              isTermux && !isRecipeCompatibleWithTermux(recipe);
            const portConflicts =
              installedMatch || linuxOnlyLocked
                ? []
                : findRecipePortConflicts(recipe, activeInventory, queue);
            const hasConflict = portConflicts.length > 0;

            return (
              <Panel
                key={recipe.id}
                className="flex flex-col justify-between"
              >
                <div>
                  <PanelHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <PackageIcon
                          size={14}
                          className="shrink-0 text-ink-secondary"
                        />
                        <span>{tr(recipe.name)}</span>
                      </span>
                    }
                    right={
                      installedMatch ? (
                        <Tag variant="ok">{tr("Kurulu")}</Tag>
                      ) : linuxOnlyLocked ? (
                        <Tag variant="default">{tr("Sadece Linux")}</Tag>
                      ) : isQueued ? (
                        <Tag variant="accent">{tr("Kuyrukta")}</Tag>
                      ) : hasConflict ? (
                        <Tag variant="warn">{tr("Port çakışması")}</Tag>
                      ) : undefined
                    }
                  />
                  <PanelBody className="flex flex-col gap-3">
                    <p className="text-[13px] leading-relaxed text-ink-secondary">
                      {tr(recipe.description)}
                    </p>

                    <div
                      title={tr("Desteklenen sistemler: {0}", recipe.supported_os.join(", "))}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted"
                    >
                      <span>{tr(recipe.category)}</span>
                      <span className="tabular-nums">
                        {tr("En az {0} MB RAM", recipe.min_ram_mb)}
                      </span>
                      {recipe.ports.length > 0 && (
                        <span className="tabular-nums">
                          Port {recipe.ports.join(", ")}
                        </span>
                      )}
                    </div>

                    {hasConflict && (
                      <p className="flex items-start gap-1.5 text-[12px] text-status-warn">
                        <AlertIcon size={13} className="mt-0.5 shrink-0" />
                        <span>{formatConflictMessage(portConflicts)}</span>
                      </p>
                    )}
                  </PanelBody>
                </div>

                <div className="flex items-center justify-between gap-3 px-[14px] pb-[14px]">
                  <span className="font-mono tabular-nums text-[11px] text-ink-muted">
                    {installedMatch
                      ? tr("Sürüm: {0}", installedMatch.version)
                      : tr("{0} kurulum adımı", recipe.install_steps.length)}
                  </span>

                  {installedMatch ? (
                    <Button variant="default" size="sm" disabled>
                      <LockIcon size={13} />
                      {tr("Kurulu")}
                    </Button>
                  ) : linuxOnlyLocked ? (
                    <Button variant="default" size="sm" disabled>
                      <LockIcon size={13} />
                      {tr("Sadece Linux")}
                    </Button>
                  ) : isQueued && queuedItem ? (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => removeFromQueue(queuedItem.id)}
                    >
                      {tr("Çıkar")}
                    </Button>
                  ) : (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => handleEnqueue(recipe)}
                    >
                      <PlusIcon size={13} className="text-accent" />
                      {tr("Kuyruğa Ekle")}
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
