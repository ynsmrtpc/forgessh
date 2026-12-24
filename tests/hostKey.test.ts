import { describe, expect, test } from "bun:test";
import { parseHostKeyChange } from "../src/lib/hostKey";

describe("parseHostKeyChange", () => {
  test("arka ucun hata iletisinden iki parmak izini okur", () => {
    const change = parseHostKeyChange(
      "SSH bağlantısı kurulamadı: SSH sunucu anahtar parmak izi uyuşmuyor (olası MITM saldırısı veya sunucu yeniden kurulumu). Beklenen: SHA256:9+xiQEHH/a0, Gözlenen: SHA256:r8FgKp8H. Bağlantı güvenlik nedeniyle reddedildi."
    );
    expect(change).toEqual({ expected: "SHA256:9+xiQEHH/a0", observed: "SHA256:r8FgKp8H" });
  });

  test("başka hatalarda null döner", () => {
    expect(parseHostKeyChange("Bağlantı zaman aşımına uğradı")).toBeNull();
  });
});
