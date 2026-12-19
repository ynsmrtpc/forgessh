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
          sources.push(`Sunucu (${lp.process})`);
        }
      }
    }

    for (const qItem of otherQueueItems) {
      if (getEffectiveQueuePorts(qItem).includes(port)) {
        sources.push(`Kuyruk (${qItem.name})`);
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

  const [selectedCategory, setSelectedCategory] = useState<string>("Tümü");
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
    return ["Tümü", ...unique];
  }, [recipes]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Tümü: recipes.length };
    for (const recipe of recipes) {
      counts[recipe.category] = (counts[recipe.category] ?? 0) + 1;
    }
    return counts;
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase("tr-TR");

    return recipes.filter((recipe) => {
      if (
        selectedCategory !== "Tümü" &&
        recipe.category !== selectedCategory
      ) {
        return false;
      }

      if (!normalizedQuery) return true;

      const haystack = [
        recipe.id,
        recipe.name,
        recipe.category,
        recipe.description,
        recipe.ports.join(" "),
        recipe.supported_os.join(" "),
      ]
        .join(" ")
        .toLocaleLowerCase("tr-TR");

      return haystack.includes(normalizedQuery);
    });
  }, [recipes, selectedCategory, searchQuery]);

  const handleEnqueue = (recipe: RecipeSpec) => {
    addToQueue({
      id: `q-${recipe.id}`,
      recipeId: recipe.id,
      name: recipe.name,
      ports: recipe.ports,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-3">
        <div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">
            02 / PAKET KATALOĞU
          </div>
          <h1 className="mt-0.5 font-display text-[20px] font-bold tracking-[-0.01em] text-ink">
            YAML Reçete Kataloğu
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeServer && (
            <Tag variant="default">
              HEDEF: {activeServer.name} ({activeServer.osLabel})
            </Tag>
          )}
          <Button size="sm" onClick={() => setActivePage("queue")}>
            <QueueIcon size={13} />
            Kuyruğu Gör ({queue.length})
          </Button>
        </div>
      </div>

      {isTermux && (
        <AlertStrip variant="warn">
          <AlertIcon size={15} className="shrink-0 text-status-warn" />
          <div className="text-[12.5px] text-ink">
            <span className="font-semibold">Termux Paket Modu (pkg):</span>{" "}
            <span className="text-ink-secondary">
              Ubuntu/Debian <span className="font-mono">apt</span> ve{" "}
              <span className="font-mono">systemd</span> gerektiren reçeteler{" "}
              <span className="font-mono">SADECE LINUX</span> olarak kilitlenir.
              Termux paketlerini Canlı Terminal üzerinden{" "}
              <span className="font-mono">pkg install</span> ile kurabilirsiniz.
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
        <PanelBody className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <label htmlFor="catalog-search" className="sr-only">
                Paket ara
              </label>
              <input
                id="catalog-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Paket adı, kategori, açıklama veya port ara (örn. docker, 80, postgres)..."
                className="w-full rounded-[2px] border border-hairline bg-surface px-3 py-1.5 font-sans text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                {filteredRecipes.length} / {recipes.length} REÇETE
              </span>
              {(searchQuery.trim() !== "" || selectedCategory !== "Tümü") && (
                <Button
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("Tümü");
                  }}
                >
                  Sıfırla
                </Button>
              )}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 border-t border-hairline pt-3"
            role="tablist"
            aria-label="Paket kategorileri"
          >
            {categories.map((category) => {
              const isSelected = selectedCategory === category;
              const count = categoryCounts[category] ?? 0;

              return (
                <Button
                  key={category}
                  size="sm"
                  variant={isSelected ? "primary" : "default"}
                  onClick={() => setSelectedCategory(category)}
                >
                  <span>{category}</span>
                  <span className="font-mono tabular-nums text-[10.5px] opacity-80">
                    ({count})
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
            YAML reçeteleri yükleniyor...
          </PanelBody>
        </Panel>
      ) : filteredRecipes.length === 0 ? (
        <Panel>
          <PanelBody className="flex flex-col items-start gap-3 py-6">
            <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
              SONUÇ BULUNAMADI
            </div>
            <p className="text-[13px] text-ink-secondary">
              Seçili kategori veya arama terimiyle eşleşen bir YAML reçetesi
              yok.
            </p>
            <Button
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("Tümü");
              }}
            >
              Tüm Reçeteleri Göster
            </Button>
          </PanelBody>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredRecipes.map((recipe) => {
            const installedMatch = activeInventory?.installedSoftware.find(
              (sw) =>
                sw.recipeId === recipe.id ||
                sw.name.toLocaleLowerCase("tr-TR") ===
                  recipe.name.toLocaleLowerCase("tr-TR")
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
                        <span>{recipe.name}</span>
                      </span>
                    }
                    right={
                      installedMatch ? (
                        <Tag variant="ok">KURULU</Tag>
                      ) : linuxOnlyLocked ? (
                        <Tag variant="default">SADECE LINUX</Tag>
                      ) : isQueued ? (
                        <Tag variant="accent">Kuyrukta</Tag>
                      ) : hasConflict ? (
                        <Tag variant="warn">
                          PORT ÇAKIŞMASI (
                          {portConflicts.map((c) => c.port).join(", ")})
                        </Tag>
                      ) : (
                        <Tag variant="default">{recipe.id}</Tag>
                      )
                    }
                  />
                  <PanelBody className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Tag variant="default">{recipe.category}</Tag>
                      <Tag variant="default">
                        <span className="font-mono tabular-nums">
                          MIN {recipe.min_ram_mb} MB RAM
                        </span>
                      </Tag>
                      <Tag variant={hasConflict ? "warn" : "default"}>
                        <span className="font-mono tabular-nums">
                          {recipe.ports.length === 0
                            ? "PORT: YOK"
                            : `PORT: ${recipe.ports.join(", ")}`}
                        </span>
                      </Tag>
                    </div>

                    <p className="text-[13px] leading-relaxed text-ink-secondary">
                      {recipe.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
                      <span>OS:</span>
                      <span>{recipe.supported_os.join(" · ")}</span>
                    </div>

                    {hasConflict && (
                      <AlertStrip
                        variant="warn"
                        title={`Port Çakışması (${portConflicts
                          .map((c) => c.port)
                          .join(", ")})`}
                      >
                        <span className="inline-flex items-start gap-1.5 font-mono text-[11px]">
                          <AlertIcon size={13} className="mt-0.5 shrink-0" />
                          <span>{formatConflictMessage(portConflicts)}</span>
                        </span>
                      </AlertStrip>
                    )}
                  </PanelBody>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-hairline bg-surface px-[14px] py-[10px]">
                  <span className="font-mono tabular-nums text-[11px] text-ink-muted">
                    {installedMatch
                      ? `Sürüm: ${installedMatch.version}`
                      : `${recipe.install_steps.length} kurulum adımı`}
                  </span>

                  {installedMatch ? (
                    <Button variant="default" size="sm" disabled>
                      <LockIcon size={13} />
                      Kurulu · Korumalı
                    </Button>
                  ) : linuxOnlyLocked ? (
                    <Button variant="default" size="sm" disabled>
                      <LockIcon size={13} />
                      Sadece Linux
                    </Button>
                  ) : isQueued && queuedItem ? (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => removeFromQueue(queuedItem.id)}
                    >
                      Çıkar
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleEnqueue(recipe)}
                    >
                      <PlusIcon size={13} />
                      Kuyruğa Ekle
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
