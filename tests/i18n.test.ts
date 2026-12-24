import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { TRANSLATIONS } from "../src/lib/i18n";
import { EN } from "../src/lib/locales/en";
import { EN_BACKEND } from "../src/lib/locales/enBackend";
import { setCurrentLocale, tr, trBackend } from "../src/lib/tr";

const ROOT = join(import.meta.dir, "..");
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

function filesUnder(dir: string, extension: RegExp): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true })
    .map((name) => join(ROOT, dir, String(name)))
    .filter((path) => extension.test(path));
}

/** `tr("...")` çağrılarındaki düz metin anahtarlar. */
function trKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const path of filesUnder("src", /\.tsx?$/)) {
    const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && node.expression.getText(source) === "tr") {
        const [first] = node.arguments;
        if (first && ts.isStringLiteralLike(first)) keys.set(first.text, path);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return keys;
}

/** Rust kaynağındaki Türkçe metinler; test modülleri, yorumlar ve kabuk betikleri dışında. */
function rustMessages(): Map<string, string> {
  const messages = new Map<string, string>();
  const literal = /\/\/[^\n]*|r(#+)"[\s\S]*?"\1|'(?:\\.|[^'\\\n])'|"((?:\\[\s\S]|[^"\\])*)"/g;
  for (const path of filesUnder("src-tauri/src", /\.rs$/)) {
    const code = readFileSync(path, "utf8")
      .replace(/\r\n/g, "\n")
      .split(/#\[cfg\(test\)\]\nmod /)[0];
    for (const match of code.matchAll(literal)) {
      const raw = match[2];
      if (raw === undefined || !TURKISH.test(raw)) continue;
      if (/(?:expect|eprintln!)\(\s*$/.test(code.slice(0, match.index))) continue;
      // Kabuk betikleri, sanal terminal çıktısı ve AI yönergesi arayüz iletisi değildir.
      if (/\\x1b|>&2|Sen Linux|Hedef İşletim Sistemi/.test(raw)) continue;
      let index = 0;
      const message = raw
        .replace(/\\\n\s*/g, "")
        .replace(/\\n/g, "\n")
        .replace(/\\(["\\])/g, "$1")
        .replace(/\{\{|\}\}|\{[^{}]*\}/g, (part) =>
          part === "{{" ? "{" : part === "}}" ? "}" : `{${index++}}`
        );
      messages.set(message, path);
    }
  }
  return messages;
}

const placeholders = (text: string) => [...new Set(text.match(/\{\d+/g) ?? [])].sort().join();

afterEach(() => setCurrentLocale("tr"));

describe("sözlükler", () => {
  test("arayüzdeki her metnin İngilizcesi var", () => {
    const missing = [...trKeys()].filter(([key]) => !(key in EN));
    expect(missing).toEqual([]);
  });

  test("Rust tarafındaki her iletinin İngilizcesi var", () => {
    const missing = [...rustMessages()].filter(([key]) => !(key in EN_BACKEND));
    expect(missing).toEqual([]);
  });

  test("reçetelerin adı, kategorisi ve açıklaması çevrilmiş", () => {
    const missing: string[] = [];
    for (const path of filesUnder("recipes", /\.ya?ml$/)) {
      for (const match of readFileSync(path, "utf8").matchAll(/^(?:name|category|description): *(.+?)\r?$/gm)) {
        const text = match[1].replace(/^(["'])(.*)\1$/, "$2");
        if (TURKISH.test(text) && !(text in EN)) missing.push(text);
      }
    }
    expect(missing).toEqual([]);
  });

  test("yer tutucular iki dilde aynı", () => {
    const wrong = Object.entries({ ...EN, ...EN_BACKEND }).filter(
      ([source, english]) => placeholders(source) !== placeholders(english)
    );
    expect(wrong).toEqual([]);
  });

  test("anahtarlı metinler iki dilde de tanımlı", () => {
    expect(Object.keys(TRANSLATIONS.en).sort()).toEqual(Object.keys(TRANSLATIONS.tr).sort());
  });
});

describe("tr", () => {
  test("Türkçede kaynak metni, İngilizcede çeviriyi yazar", () => {
    expect(tr("{0} öğe", 3)).toBe("3 öğe");
    setCurrentLocale("en");
    expect(tr("{0} öğe", 3)).toBe("3 items");
    expect(tr("{0} öğe", 1)).toBe("1 item");
  });
});

describe("trBackend", () => {
  test("Türkçede iletiye dokunmaz", () => {
    expect(trBackend("Kurulum durduruldu")).toBe("Kurulum durduruldu");
  });

  test("iç içe geçmiş iletileri çevirir", () => {
    setCurrentLocale("en");
    expect(trBackend("SSH bağlantısı kurulamadı: Bağlantı zaman aşımına uğradı")).toBe(
      "Could not establish the SSH connection: The connection timed out"
    );
  });

  test("uygulamanın yazmadığı metni olduğu gibi bırakır", () => {
    setCurrentLocale("en");
    expect(trBackend("E: Unable to locate package foo")).toBe("E: Unable to locate package foo");
  });
});
