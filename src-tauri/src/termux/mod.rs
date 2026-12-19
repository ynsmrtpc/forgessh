use std::time::Duration;

use serde_json::Value;

use crate::models::{
    TermuxActionResult, TermuxBatteryInfo, TermuxDeviceStatus, TermuxServiceInfo,
    TermuxServiceLogResult, TermuxServicesResponse, TermuxWifiInfo,
};
use crate::ssh::transport::{SshError, SshTransport};

const DEFAULT_PREFIX: &str = "/data/data/com.termux/files/usr";
const DEFAULT_HOME: &str = "/data/data/com.termux/files/home";

const STATUS_PROBE_CMD: &str = r#"
PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
HOME_DIR="${HOME:-/data/data/com.termux/files/home}"
NOW=$(date +%s 2>/dev/null || echo 0)
printf '__TERMUX_STATUS__\n'
printf 'TERMUX_VERSION=%s\n' "${TERMUX_VERSION:-}"
printf 'PREFIX=%s\n' "$PREFIX"
printf 'HOME=%s\n' "$HOME_DIR"
printf 'UNAME_O=%s\n' "$(uname -o 2>/dev/null || true)"
printf 'ANDROID_VERSION=%s\n' "$(command -v getprop >/dev/null 2>&1 && getprop ro.build.version.release 2>/dev/null || true)"
printf 'DEVICE_MODEL=%s\n' "$(command -v getprop >/dev/null 2>&1 && getprop ro.product.model 2>/dev/null || true)"
printf 'NOW=%s\n' "$NOW"
if command -v termux-battery-status >/dev/null 2>&1; then printf 'API=1\n'; else printf 'API=0\n'; fi
if command -v sv >/dev/null 2>&1 && [ -d "$PREFIX/var/service" ]; then printf 'SERVICES=1\n'; else printf 'SERVICES=0\n'; fi
if [ -d "$HOME_DIR/storage" ]; then printf 'STORAGE=1\n'; else printf 'STORAGE=0\n'; fi
if [ -f "$HOME_DIR/panel/public/api.php" ]; then printf 'PANEL=1\n'; else printf 'PANEL=0\n'; fi
if [ -f "$HOME_DIR/panel/data/state/wakelock" ]; then
  printf 'WAKELOCK_STATE=%s\n' "$(cat "$HOME_DIR/panel/data/state/wakelock" 2>/dev/null || true)"
fi
BAT_FILE="$HOME_DIR/panel/data/state/battery.json"
if [ -f "$BAT_FILE" ]; then
  printf 'BAT_MTIME=%s\n' "$(stat -c %Y "$BAT_FILE" 2>/dev/null || echo 0)"
  printf '__BAT_JSON_START__\n'
  cat "$BAT_FILE" 2>/dev/null || true
  printf '\n__BAT_JSON_END__\n'
fi
WIFI_FILE="$HOME_DIR/panel/data/state/wifi.json"
if [ -f "$WIFI_FILE" ]; then
  printf 'WIFI_MTIME=%s\n' "$(stat -c %Y "$WIFI_FILE" 2>/dev/null || echo 0)"
  printf '__WIFI_JSON_START__\n'
  cat "$WIFI_FILE" 2>/dev/null || true
  printf '\n__WIFI_JSON_END__\n'
fi
"#;

const LIST_SERVICES_CMD: &str = r#"
PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
SVDIR="$PREFIX/var/service"
LOGDIR="$PREFIX/var/log/sv"
if [ ! -d "$SVDIR" ] || ! command -v sv >/dev/null 2>&1; then
  printf '__SV_MISSING__\n%s\n' "$SVDIR"
  exit 0
fi
printf '__SV_DIR__=%s\n' "$SVDIR"
for runfile in "$SVDIR"/*/run; do
  [ -f "$runfile" ] || continue
  svcdir=$(dirname "$runfile")
  name=$(basename "$svcdir")
  status=$(SVDIR="$SVDIR" sv status "$name" 2>&1 || true)
  down=0
  [ -f "$svcdir/down" ] && down=1
  haslog=0
  [ -f "$LOGDIR/$name/current" ] && haslog=1
  printf '__SVC__|%s|%s|%s|%s\n' "$name" "$down" "$haslog" "$status"
done
"#;

/// POSIX kabuk argümanlarını tek tırnak içinde güvenli biçimde kaçışlar.
pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Runit/termux-services birim adını katı biçimde doğrular (`^[A-Za-z0-9._-]{1,40}$`).
pub fn validate_service_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 40 {
        return Err(format!("Geçersiz Termux servis adı uzunluğu: '{name}'"));
    }
    if name.starts_with('-') || name == "." || name == ".." || name.contains("..") {
        return Err(format!("Geçersiz Termux servis adı: '{name}'"));
    }
    if !name
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err(format!(
            "Geçersiz Termux servis adı: '{name}' (yalnızca A-Z, a-z, 0-9, '.', '_', '-')"
        ));
    }
    Ok(())
}

fn non_empty_opt(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn extract_section<'a>(raw: &'a str, start_marker: &str, end_marker: &str) -> Option<&'a str> {
    let start_idx = raw.find(start_marker)? + start_marker.len();
    let rest = &raw[start_idx..];
    let end_idx = rest.find(end_marker)?;
    let content = rest[..end_idx].trim();
    if content.is_empty() {
        None
    } else {
        Some(content)
    }
}

fn json_opt_string(v: &Value, keys: &[&str]) -> Option<String> {
    for key in keys {
        if let Some(val) = v.get(*key) {
            if let Some(s) = val.as_str() {
                let t = s.trim();
                if !t.is_empty() {
                    return Some(t.to_string());
                }
            }
        }
    }
    None
}

fn json_opt_f64(v: &Value, keys: &[&str]) -> Option<f64> {
    for key in keys {
        if let Some(val) = v.get(*key) {
            if let Some(n) = val.as_f64() {
                return Some(n);
            }
            if let Some(s) = val.as_str() {
                if let Ok(n) = s.trim().parse::<f64>() {
                    return Some(n);
                }
            }
        }
    }
    None
}

fn compute_age_seconds(now_epoch: u64, mtime: u64) -> Option<u64> {
    if now_epoch > 0 && mtime > 0 && now_epoch >= mtime {
        Some(now_epoch - mtime)
    } else {
        None
    }
}

/// Termux batarya JSON çıktısını (`battery.json` veya `termux-battery-status`) ayrıştırır.
pub fn parse_battery_json(raw: &str, age_seconds: Option<u64>) -> Option<TermuxBatteryInfo> {
    let v: Value = serde_json::from_str(raw.trim()).ok()?;
    if !v.is_object() {
        return None;
    }

    let percentage = json_opt_f64(&v, &["percentage"]).and_then(|n| {
        if (0.0..=100.0).contains(&n) {
            Some(n.round() as u8)
        } else {
            None
        }
    });

    Some(TermuxBatteryInfo {
        percentage,
        status: json_opt_string(&v, &["status"]),
        plugged: json_opt_string(&v, &["plugged"]),
        health: json_opt_string(&v, &["health"]),
        temperature: json_opt_f64(&v, &["temperature"]).map(|n| n as f32),
        voltage: json_opt_f64(&v, &["voltage"]).map(|n| n.round() as i64),
        current: json_opt_f64(&v, &["current", "current_now"]).map(|n| n.round() as i64),
        age_seconds,
    })
}

/// Termux Wi-Fi JSON çıktısını (`wifi.json` veya `termux-wifi-connectioninfo`) ayrıştırır.
pub fn parse_wifi_json(raw: &str, age_seconds: Option<u64>) -> Option<TermuxWifiInfo> {
    let v: Value = serde_json::from_str(raw.trim()).ok()?;
    if !v.is_object() {
        return None;
    }

    Some(TermuxWifiInfo {
        ip: json_opt_string(&v, &["ip"]),
        ssid: json_opt_string(&v, &["ssid"]),
        rssi: json_opt_f64(&v, &["rssi"]).map(|n| n.round() as i32),
        link_speed_mbps: json_opt_f64(&v, &["link_speed_mbps", "link_speed"])
            .map(|n| n.round() as i32),
        frequency_mhz: json_opt_f64(&v, &["frequency_mhz", "frequency"]).map(|n| n.round() as i32),
        age_seconds,
    })
}

/// Tek bir `sv status <ad>` çıktısını `(state, pid, since_seconds)` olarak ayrıştırır.
pub fn parse_sv_status_line(raw: &str) -> (String, Option<u32>, Option<u64>) {
    let main_part = raw.split(';').next().unwrap_or(raw).trim();
    let lower = main_part.to_ascii_lowercase();

    let state = if lower.starts_with("run:") {
        "run"
    } else if lower.starts_with("down:") {
        "down"
    } else if lower.starts_with("fail:") {
        "fail"
    } else if lower.starts_with("finish:") {
        "finish"
    } else if lower.starts_with("warning:") {
        "warning"
    } else {
        "unknown"
    }
    .to_string();

    let pid = if let Some(idx) = lower.find("(pid ") {
        let rest = &lower[idx + 5..];
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        digits.parse::<u32>().ok()
    } else {
        None
    };

    let since_seconds = parse_sv_seconds(main_part);
    (state, pid, since_seconds)
}

fn parse_sv_seconds(main_part: &str) -> Option<u64> {
    let after_colon = main_part.rsplit_once(':')?.1;
    for token in after_colon.split(|c: char| c.is_whitespace() || c == ',' || c == ')') {
        if let Some(num) = token.strip_suffix('s') {
            if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                return num.parse::<u64>().ok();
            }
        }
    }
    None
}

/// `LIST_SERVICES_CMD` çıktısını `TermuxServicesResponse` yapısına dönüştürür.
pub fn parse_services_listing(stdout: &str) -> TermuxServicesResponse {
    let mut lines = stdout.lines();
    let mut sv_dir = format!("{DEFAULT_PREFIX}/var/service");
    let mut services = Vec::new();

    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        if trimmed == "__SV_MISSING__" {
            if let Some(next_line) = lines.next() {
                let candidate = next_line.trim();
                if !candidate.is_empty() {
                    sv_dir = candidate.to_string();
                }
            }
            return TermuxServicesResponse {
                installed: false,
                sv_dir,
                services: Vec::new(),
            };
        }
        if let Some(dir) = trimmed.strip_prefix("__SV_DIR__=") {
            if !dir.trim().is_empty() {
                sv_dir = dir.trim().to_string();
            }
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("__SVC__|") {
            let mut parts = rest.splitn(4, '|');
            let Some(name) = parts.next().map(str::trim) else {
                continue;
            };
            if validate_service_name(name).is_err() {
                continue;
            }
            let down_flag = parts.next().map(str::trim).unwrap_or("1");
            let has_log_flag = parts.next().map(str::trim).unwrap_or("0");
            let status_raw = parts.next().unwrap_or("");
            let (state, pid, since_seconds) = parse_sv_status_line(status_raw);

            services.push(TermuxServiceInfo {
                name: name.to_string(),
                state,
                pid,
                since_seconds,
                autostart: down_flag == "0",
                has_log: has_log_flag == "1",
            });
        }
    }

    services.sort_by(|a, b| a.name.cmp(&b.name));

    TermuxServicesResponse {
        installed: true,
        sv_dir,
        services,
    }
}

/// Termux cihaz durumunu (önbellekli `termux-panel` JSON dosyaları öncelikli,
/// MIUI askıda kalma korumalı `timeout 5` Termux:API yedekli) getirir.
pub async fn fetch_termux_status(
    transport: &dyn SshTransport,
) -> Result<TermuxDeviceStatus, String> {
    let out = tokio::time::timeout(Duration::from_secs(12), transport.exec(STATUS_PROBE_CMD))
        .await
        .map_err(|_| "Termux durum yoklaması zaman aşımına uğradı.".to_string())?
        .map_err(|e| e.to_string())?;

    if out.exit_code != 0 && !out.stdout.contains("__TERMUX_STATUS__") {
        let msg = combine_output(&out.stdout, &out.stderr);
        return Err(if msg.is_empty() {
            format!("Termux durum yoklaması başarısız (çıkış kodu: {}).", out.exit_code)
        } else {
            msg
        });
    }

    let raw = &out.stdout;
    let mut termux_version: Option<String> = None;
    let mut prefix_dir = DEFAULT_PREFIX.to_string();
    let mut home_dir = DEFAULT_HOME.to_string();
    let mut uname_o = String::new();
    let mut android_version: Option<String> = None;
    let mut device_model: Option<String> = None;
    let mut now_epoch: u64 = 0;
    let mut bat_mtime: u64 = 0;
    let mut wifi_mtime: u64 = 0;
    let mut api_available = false;
    let mut services_available = false;
    let mut storage_linked = false;
    let mut panel_detected = false;
    let mut wake_lock_likely_active: Option<bool> = None;

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("__") {
            continue;
        }
        if let Some((key, val)) = trimmed.split_once('=') {
            let v = val.trim();
            match key.trim() {
                "TERMUX_VERSION" => termux_version = non_empty_opt(v),
                "PREFIX" if !v.is_empty() => prefix_dir = v.to_string(),
                "HOME" if !v.is_empty() => home_dir = v.to_string(),
                "UNAME_O" => uname_o = v.to_string(),
                "ANDROID_VERSION" => android_version = non_empty_opt(v),
                "DEVICE_MODEL" => device_model = non_empty_opt(v),
                "NOW" => now_epoch = v.parse::<u64>().unwrap_or(0),
                "BAT_MTIME" => bat_mtime = v.parse::<u64>().unwrap_or(0),
                "WIFI_MTIME" => wifi_mtime = v.parse::<u64>().unwrap_or(0),
                "API" => api_available = v == "1",
                "SERVICES" => services_available = v == "1",
                "STORAGE" => storage_linked = v == "1",
                "PANEL" => panel_detected = v == "1",
                "WAKELOCK_STATE" => {
                    wake_lock_likely_active = match v.to_ascii_lowercase().as_str() {
                        "1" | "true" | "on" | "active" | "enabled" => Some(true),
                        "0" | "false" | "off" | "inactive" | "disabled" => Some(false),
                        _ => None,
                    };
                }
                _ => {}
            }
        }
    }

    let is_termux = termux_version.is_some()
        || prefix_dir.contains("com.termux")
        || uname_o.eq_ignore_ascii_case("android");

    let mut battery = extract_section(raw, "__BAT_JSON_START__", "__BAT_JSON_END__")
        .and_then(|json| parse_battery_json(json, compute_age_seconds(now_epoch, bat_mtime)));
    let mut wifi = extract_section(raw, "__WIFI_JSON_START__", "__WIFI_JSON_END__")
        .and_then(|json| parse_wifi_json(json, compute_age_seconds(now_epoch, wifi_mtime)));

    let mut notes = Vec::new();
    if battery.is_some() || wifi.is_some() {
        notes.push("Pil/Wi-Fi verisi termux-panel önbelleğinden anlık okundu.");
    }

    if api_available && battery.is_none() {
        let cmd = "command -v termux-battery-status >/dev/null 2>&1 && timeout -k 1 5 termux-battery-status 2>/dev/null || true";
        if let Ok(Ok(api_out)) =
            tokio::time::timeout(Duration::from_secs(7), transport.exec(cmd)).await
        {
            if api_out.exit_code == 0 {
                battery = parse_battery_json(&api_out.stdout, Some(0));
            }
        }
        if battery.is_none() {
            notes.push(
                "termux-battery-status yanıt vermedi (MIUI/Android pil kısıtlaması veya Termux:API uygulaması eksik olabilir).",
            );
        }
    }

    if api_available && wifi.is_none() {
        let cmd = "command -v termux-wifi-connectioninfo >/dev/null 2>&1 && timeout -k 1 5 termux-wifi-connectioninfo 2>/dev/null || true";
        if let Ok(Ok(api_out)) =
            tokio::time::timeout(Duration::from_secs(7), transport.exec(cmd)).await
        {
            if api_out.exit_code == 0 {
                wifi = parse_wifi_json(&api_out.stdout, Some(0));
            }
        }
        if wifi.is_none() {
            notes.push(
                "termux-wifi-connectioninfo yanıt vermedi (Konum izni veya Termux:API kontrol edilmeli).",
            );
        }
    }

    if !api_available && battery.is_none() && wifi.is_none() {
        notes.push(
            "Pil ve Wi-Fi verisi için `pkg install termux-api` ve Termux:API uygulaması gereklidir.",
        );
    }

    let note = if notes.is_empty() {
        None
    } else {
        Some(notes.join(" "))
    };

    Ok(TermuxDeviceStatus {
        is_termux,
        termux_version,
        prefix_dir,
        home_dir,
        android_version,
        device_model,
        battery,
        wifi,
        termux_api_available: api_available,
        termux_services_available: services_available,
        storage_linked,
        panel_detected,
        wake_lock_likely_active,
        note,
    })
}

/// Termux CPU wake-lock kilidini açar (`termux-wake-lock`) veya serbest bırakır (`termux-wake-unlock`).
pub async fn set_wake_lock(
    transport: &dyn SshTransport,
    enabled: bool,
) -> Result<TermuxActionResult, String> {
    let bin = if enabled {
        "termux-wake-lock"
    } else {
        "termux-wake-unlock"
    };
    let cmd = format!(
        "if command -v {bin} >/dev/null 2>&1; then timeout -k 1 5 {bin} 2>&1; else echo '__MISSING__'; exit 127; fi"
    );
    let out = tokio::time::timeout(Duration::from_secs(8), transport.exec(&cmd))
        .await
        .map_err(|_| format!("{bin} komutu zaman aşımına uğradı."))?
        .map_err(|e| e.to_string())?;

    if out.stdout.contains("__MISSING__") {
        return Err(format!(
            "{bin} bulunamadı. Termux üzerinde `termux-tools` paketinin kurulu olduğundan emin olun."
        ));
    }

    let combined = combine_output(&out.stdout, &out.stderr);
    if out.exit_code == 0 {
        let msg = if combined.is_empty() {
            if enabled {
                "Wake-lock etkinleştirildi (termux-wake-lock).".to_string()
            } else {
                "Wake-lock kaldırıldı (termux-wake-unlock).".to_string()
            }
        } else {
            combined
        };
        Ok(TermuxActionResult {
            ok: true,
            output: msg,
        })
    } else {
        Ok(TermuxActionResult {
            ok: false,
            output: if combined.is_empty() {
                format!("{bin} başarısız oldu (çıkış kodu: {}).", out.exit_code)
            } else {
                combined
            },
        })
    }
}

/// `$PREFIX/var/service` altındaki runit servislerini listeler.
pub async fn list_services(transport: &dyn SshTransport) -> Result<TermuxServicesResponse, SshError> {
    let out = tokio::time::timeout(Duration::from_secs(12), transport.exec(LIST_SERVICES_CMD))
        .await
        .map_err(|_| SshError::Timeout)??;
    if out.exit_code != 0 && !out.stdout.contains("__SV_") {
        let msg = combine_output(&out.stdout, &out.stderr);
        return Err(SshError::CommandFailed(if msg.is_empty() {
            format!("Termux servis listesi alınamadı (çıkış kodu: {})", out.exit_code)
        } else {
            msg
        }));
    }
    Ok(parse_services_listing(&out.stdout))
}

/// Doğrulanmış runit servisi üzerinde `start`, `stop`, `restart`, `reload`, `enable` veya `disable` işlemi yapar.
pub async fn run_service_action(
    transport: &dyn SshTransport,
    name: &str,
    action: &str,
) -> Result<TermuxActionResult, String> {
    validate_service_name(name)?;
    if !matches!(
        action,
        "start" | "stop" | "restart" | "reload" | "enable" | "disable"
    ) {
        return Err(format!("Geçersiz Termux servis aksiyonu: '{action}'"));
    }

    let qname = shell_quote(name);
    let action_body = match action {
        "start" => format!("SVDIR=\"$SVDIR\" sv start {qname} 2>&1"),
        "stop" => format!("SVDIR=\"$SVDIR\" sv stop {qname} 2>&1"),
        "restart" => format!("SVDIR=\"$SVDIR\" sv restart {qname} 2>&1"),
        "reload" => {
            if name == "nginx" {
                format!(
                    "if [ -d \"$HOME_DIR/.nginx\" ]; then nginx -p \"$HOME_DIR/.nginx\" -t 2>&1 && SVDIR=\"$SVDIR\" sv hup {qname} 2>&1; else SVDIR=\"$SVDIR\" sv hup {qname} 2>&1; fi"
                )
            } else {
                format!("SVDIR=\"$SVDIR\" sv hup {qname} 2>&1")
            }
        }
        "enable" => format!("rm -f \"$SVDIR\"/{qname}/down"),
        "disable" => format!("touch \"$SVDIR\"/{qname}/down"),
        _ => unreachable!(),
    };

    let cmd = format!(
        "PREFIX=\"${{PREFIX:-{DEFAULT_PREFIX}}}\"; HOME_DIR=\"${{HOME:-{DEFAULT_HOME}}}\"; SVDIR=\"$PREFIX/var/service\"; \
if [ ! -d \"$SVDIR\"/{qname} ]; then echo \"Servis dizini bulunamadı: $SVDIR/{name}\" >&2; exit 1; fi; \
{action_body}"
    );

    let out = tokio::time::timeout(Duration::from_secs(15), transport.exec(&cmd))
        .await
        .map_err(|_| format!("'{name}' için '{action}' işlemi zaman aşımına uğradı."))?
        .map_err(|e| e.to_string())?;

    let combined = combine_output(&out.stdout, &out.stderr);
    let output = if !combined.is_empty() {
        combined
    } else if out.exit_code == 0 {
        format!("{name} için '{action}' işlemi tamamlandı.")
    } else {
        format!("{name} için '{action}' başarısız (çıkış kodu: {}).", out.exit_code)
    };

    Ok(TermuxActionResult {
        ok: out.exit_code == 0,
        output,
    })
}

/// `$PREFIX/var/log/sv/<name>/current` dosyasının son `lines` (10..=2000, varsayılan 200) satırını okur.
pub async fn fetch_service_logs(
    transport: &dyn SshTransport,
    name: &str,
    lines: Option<u32>,
) -> Result<TermuxServiceLogResult, String> {
    validate_service_name(name)?;
    let clamped = lines.unwrap_or(200).clamp(10, 2000);
    let qname = shell_quote(name);

    let cmd = format!(
        "PREFIX=\"${{PREFIX:-{DEFAULT_PREFIX}}}\"; LOGPATH=\"$PREFIX/var/log/sv\"/{qname}/current; \
printf '__LOG_PATH__=%s\\n' \"$LOGPATH\"; \
if [ -f \"$LOGPATH\" ]; then tail -n {clamped} \"$LOGPATH\" 2>&1; else echo '__LOG_MISSING__'; fi"
    );

    let out = tokio::time::timeout(Duration::from_secs(10), transport.exec(&cmd))
        .await
        .map_err(|_| format!("'{name}' log okuması zaman aşımına uğradı."))?
        .map_err(|e| e.to_string())?;

    let mut log_path = format!("{DEFAULT_PREFIX}/var/log/sv/{name}/current");
    let mut body_lines = Vec::new();
    let mut missing = false;

    for line in out.stdout.lines() {
        if let Some(p) = line.strip_prefix("__LOG_PATH__=") {
            if !p.trim().is_empty() {
                log_path = p.trim().to_string();
            }
            continue;
        }
        if line.trim() == "__LOG_MISSING__" {
            missing = true;
            continue;
        }
        body_lines.push(line);
    }

    if missing {
        return Ok(TermuxServiceLogResult {
            ok: false,
            text: format!("Log dosyası bulunamadı: {log_path}"),
            path: log_path,
        });
    }

    let text = if body_lines.is_empty() && !out.stderr.trim().is_empty() {
        out.stderr.trim().to_string()
    } else {
        body_lines.join("\n")
    };

    Ok(TermuxServiceLogResult {
        ok: out.exit_code == 0,
        text,
        path: log_path,
    })
}

fn combine_output(stdout: &str, stderr: &str) -> String {
    let out = stdout.trim();
    let err = stderr.trim();
    match (out.is_empty(), err.is_empty()) {
        (true, true) => String::new(),
        (false, true) => out.to_string(),
        (true, false) => err.to_string(),
        (false, false) => format!("{out}\n{err}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_service_name_accepts_valid_and_rejects_traversal_or_injection() {
        assert!(validate_service_name("sshd").is_ok());
        assert!(validate_service_name("php-fpm").is_ok());
        assert!(validate_service_name("durum_1.svc").is_ok());

        assert!(validate_service_name("").is_err());
        assert!(validate_service_name(&"a".repeat(41)).is_err());
        assert!(validate_service_name("-sshd").is_err());
        assert!(validate_service_name("..").is_err());
        assert!(validate_service_name("foo..bar").is_err());
        assert!(validate_service_name("nginx;id").is_err());
        assert!(validate_service_name("nginx/run").is_err());
        assert!(validate_service_name("nginx svc").is_err());
    }

    #[test]
    fn parse_sv_status_line_handles_run_down_fail_and_log_suffix() {
        assert_eq!(
            parse_sv_status_line("run: nginx: (pid 18422) 12840s; run: log: (pid 18423) 12840s"),
            ("run".to_string(), Some(18422), Some(12840))
        );
        assert_eq!(
            parse_sv_status_line("down: mysqld: 420s, normally up"),
            ("down".to_string(), None, Some(420))
        );
        assert_eq!(
            parse_sv_status_line("fail: durum: unable to change to service directory"),
            ("fail".to_string(), None, None)
        );
        assert_eq!(
            parse_sv_status_line("finish: cron: (pid 90) 3s"),
            ("finish".to_string(), Some(90), Some(3))
        );
        assert_eq!(
            parse_sv_status_line("warning: ttyd: unable to open supervise/ok"),
            ("warning".to_string(), None, None)
        );
        assert_eq!(
            parse_sv_status_line("unexpected output"),
            ("unknown".to_string(), None, None)
        );
    }

    #[test]
    fn parse_battery_and_wifi_json_accepts_cached_and_api_variants() {
        let bat_raw = r#"{
            "health": "GOOD",
            "percentage": 82,
            "plugged": "PLUGGED_AC",
            "status": "CHARGING",
            "temperature": 31.4,
            "voltage": 4210,
            "current": 850
        }"#;
        let bat = parse_battery_json(bat_raw, Some(15)).expect("batarya ayrıştırılmalı");
        assert_eq!(bat.percentage, Some(82));
        assert_eq!(bat.status.as_deref(), Some("CHARGING"));
        assert_eq!(bat.plugged.as_deref(), Some("PLUGGED_AC"));
        assert_eq!(bat.temperature, Some(31.4));
        assert_eq!(bat.voltage, Some(4210));
        assert_eq!(bat.current, Some(850));
        assert_eq!(bat.age_seconds, Some(15));

        let wifi_raw = r#"{
            "ip": "192.168.1.44",
            "ssid": "HomeNet-5G",
            "rssi": -52,
            "link_speed_mbps": 433,
            "frequency_mhz": 5180
        }"#;
        let wifi = parse_wifi_json(wifi_raw, Some(12)).expect("wifi ayrıştırılmalı");
        assert_eq!(wifi.ip.as_deref(), Some("192.168.1.44"));
        assert_eq!(wifi.ssid.as_deref(), Some("HomeNet-5G"));
        assert_eq!(wifi.rssi, Some(-52));
        assert_eq!(wifi.link_speed_mbps, Some(433));
        assert_eq!(wifi.frequency_mhz, Some(5180));
        assert_eq!(wifi.age_seconds, Some(12));
    }

    #[test]
    fn parse_services_listing_handles_installed_and_missing() {
        let raw = "\
__SV_DIR__=/data/data/com.termux/files/usr/var/service
__SVC__|sshd|0|1|run: sshd: (pid 1011) 9500s; run: log: (pid 1012) 9500s
__SVC__|mysqld|1|1|down: mysqld: 300s, normally up
__SVC__|../bad|0|0|run: bad: (pid 1) 1s
";
        let resp = parse_services_listing(raw);
        assert!(resp.installed);
        assert_eq!(resp.sv_dir, "/data/data/com.termux/files/usr/var/service");
        assert_eq!(resp.services.len(), 2);
        assert_eq!(resp.services[0].name, "mysqld");
        assert_eq!(resp.services[0].state, "down");
        assert!(!resp.services[0].autostart);
        assert!(resp.services[0].has_log);
        assert_eq!(resp.services[1].name, "sshd");
        assert_eq!(resp.services[1].state, "run");
        assert_eq!(resp.services[1].pid, Some(1011));
        assert!(resp.services[1].autostart);

        let missing = "__SV_MISSING__\n/data/data/com.termux/files/usr/var/service\n";
        let resp_missing = parse_services_listing(missing);
        assert!(!resp_missing.installed);
        assert!(resp_missing.services.is_empty());
    }
}
