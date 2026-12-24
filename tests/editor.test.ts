import { describe, expect, test } from "bun:test";
import { detectLineSeparator } from "../src/components/editor/CodeEditor";
import { detectLanguage } from "../src/components/editor/languages";

describe("detectLanguage", () => {
  const cases: [string, string, string][] = [
    ["/etc/nginx/nginx.conf", "", "nginx"],
    ["/etc/nginx/sites-available/default", "", "nginx"],
    ["/opt/app/docker-compose.yml", "", "yaml"],
    ["/opt/app/Dockerfile", "", "dockerfile"],
    ["/opt/app/.env", "", "ini"],
    ["/etc/systemd/system/app.service", "", "ini"],
    ["/usr/local/bin/yedek", "#!/bin/bash\necho", "shell"],
    ["/var/www/index.php", "<?php", "php"],
    ["/home/ali/notlar", "alınacaklar", "text"],
  ];
  test.each(cases)("%s", (path, content, expected) => {
    expect(detectLanguage(path, content)).toBe(expected);
  });
});

describe("detectLineSeparator", () => {
  test("dosyanın satır sonunu korur", () => {
    expect(detectLineSeparator("a\r\nb\r\n")).toBe("\r\n");
    expect(detectLineSeparator("a\nb\n")).toBe("\n");
  });
});
