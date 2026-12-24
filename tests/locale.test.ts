import { expect, test } from "bun:test";

/** Modül önbelleği temiz olsun diye ayrı süreçte çalışır. */
function startupLocale(stored: string, system: string): string {
  // Bileşenler gibi i18n.ts üzerinden girilir; kayıtlı dil bu yolda okunamıyordu.
  const script = `
    globalThis.localStorage = { getItem: (key) => (key === "forgessh.locale" ? ${JSON.stringify(stored)} : null), setItem() {} };
    Object.defineProperty(globalThis, "navigator", { value: { language: ${JSON.stringify(system)} } });
    await import("./src/lib/i18n.ts");
    const { useAppStore } = await import("./src/store/useAppStore.ts");
    const { getCurrentLocale } = await import("./src/lib/tr.ts");
    console.log(useAppStore.getState().locale, getCurrentLocale());
  `;
  const run = Bun.spawnSync([process.execPath, "-e", script], {
    cwd: `${import.meta.dir}/..`,
  });
  return run.stdout.toString().trim();
}

test("kayıtlı dil açılışta sistem dilinin önüne geçer", () => {
  expect(startupLocale("en", "tr-TR")).toBe("en en");
  expect(startupLocale("tr", "en-US")).toBe("tr tr");
});
