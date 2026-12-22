use std::time::Duration;

use chrono::Utc;

use crate::models::{InstalledSoftware, ListeningPort, RecipeSpec, ServerInventory, ServerType};
use crate::ssh::transport::{SshError, SshTransport};

const DEFAULT_TERMUX_PREFIX: &str = "/data/data/com.termux/files/usr";
const DEFAULT_TERMUX_HOME: &str = "/data/data/com.termux/files/home";

const ENV_PROBE_CMD: &str = concat!(
    "printf 'TERMUX_VERSION=%s\\nPREFIX=%s\\nHOME=%s\\nUNAME_O=%s\\nANDROID_VERSION=%s\\nDEVICE_MODEL=%s\\n' ",
    "\"${TERMUX_VERSION:-}\" ",
    "\"${PREFIX:-}\" ",
    "\"${HOME:-}\" ",
    "\"$(uname -o 2>/dev/null || true)\" ",
    "\"$(command -v getprop >/dev/null 2>&1 && getprop ro.build.version.release 2>/dev/null || true)\" ",
    "\"$(command -v getprop >/dev/null 2>&1 && getprop ro.product.model 2>/dev/null || true)\""
);

#[derive(Debug, Default, PartialEq, Eq)]
pub struct EnvProbe {
    pub termux_version: String,
    pub prefix_dir: String,
    pub home_dir: String,
    pub uname_o: String,
    pub android_version: String,
    pub device_model: String,
}

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Ortam ve Android/Termux özellik yoklama çıktısını ayrıştırır.
pub fn parse_env_probe(stdout: &str) -> EnvProbe {
    let mut probe = EnvProbe::default();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if let Some((key, value)) = trimmed.split_once('=') {
            let val = value.trim().to_string();
            match key.trim() {
                "TERMUX_VERSION" => probe.termux_version = val,
                "PREFIX" => probe.prefix_dir = val,
                "HOME" => probe.home_dir = val,
                "UNAME_O" => probe.uname_o = val,
                "ANDROID_VERSION" => probe.android_version = val,
                "DEVICE_MODEL" => probe.device_model = val,
                _ => {}
            }
        }
    }
    probe
}

/// Kullanıcı geçersiz kılma (`ServerType`) ve ortam yoklamasına göre sunucunun Termux olup olmadığını belirler.
pub fn resolve_is_termux(hint: ServerType, probe: &EnvProbe) -> bool {
    match hint {
        ServerType::Termux => true,
        ServerType::Linux => false,
        ServerType::Auto => {
            !probe.termux_version.is_empty()
                || probe.prefix_dir.contains("com.termux")
                || probe.uname_o.eq_ignore_ascii_case("android")
        }
    }
}

/// Android sürüm ve cihaz modeli bilgisinden Termux işletim sistemi etiketini üretir.
pub fn format_termux_os_name(android_version: Option<&str>, device_model: Option<&str>) -> String {
    let ver = android_version.map(str::trim).filter(|s| !s.is_empty());
    let model = device_model.map(str::trim).filter(|s| !s.is_empty());
    match (ver, model) {
        (Some(v), Some(m)) => format!("Termux (Android {v} · {m})"),
        (Some(v), None) => format!("Termux (Android {v})"),
        (None, Some(m)) => format!("Termux (Android · {m})"),
        (None, None) => "Termux (Android)".to_string(),
    }
}

/// Sunucu üzerinde salt-okunur (tahribatsız) keşif komutlarını çalıştırarak
/// işletim sistemi, donanım, açık portlar ve kurulu yazılım envanterini toplar.
pub async fn scan_server(
    transport: &dyn SshTransport,
    server_id: &str,
    recipes: &[RecipeSpec],
    server_type_hint: ServerType,
) -> Result<ServerInventory, SshError> {
    let probe = match transport.exec(ENV_PROBE_CMD).await {
        Ok(out) if out.exit_code == 0 || !out.stdout.trim().is_empty() => {
            parse_env_probe(&out.stdout)
        }
        _ => EnvProbe::default(),
    };

    let is_termux = resolve_is_termux(server_type_hint, &probe);
    let android_version = non_empty_opt(&probe.android_version);
    let device_model = non_empty_opt(&probe.device_model);

    let (os_pretty_name, prefix_dir, home_dir) = if is_termux {
        let resolved_prefix = non_empty_opt(&probe.prefix_dir)
            .unwrap_or_else(|| DEFAULT_TERMUX_PREFIX.to_string());
        let resolved_home = non_empty_opt(&probe.home_dir)
            .unwrap_or_else(|| DEFAULT_TERMUX_HOME.to_string());
        (
            format_termux_os_name(android_version.as_deref(), device_model.as_deref()),
            Some(resolved_prefix),
            Some(resolved_home),
        )
    } else {
        let os_out = transport.exec("cat /etc/os-release").await?;
        (
            parse_os_pretty_name(&os_out.stdout),
            non_empty_opt(&probe.prefix_dir),
            non_empty_opt(&probe.home_dir),
        )
    };

    let kernel_out = transport.exec("uname -r").await?;
    let kernel = non_empty_trimmed(&kernel_out.stdout, "bilinmiyor");

    let arch_out = transport.exec("uname -m").await?;
    let arch = non_empty_trimmed(&arch_out.stdout, "bilinmiyor");

    let nproc_out = transport.exec("nproc").await?;
    let cpu_cores = nproc_out.stdout.trim().parse::<u32>().unwrap_or(0);

    let cpu_out = transport
        .exec("grep '^cpu ' /proc/stat && sleep 1 && grep '^cpu ' /proc/stat")
        .await?;
    let cpu_usage_pct = parse_cpu_usage(&cpu_out.stdout);

    let (ram_total_mb, ram_used_mb, swap_total_mb, swap_used_mb) =
        read_memory_stats(transport, is_termux).await?;

    let (disk_total_gb, disk_used_gb) =
        read_disk_stats(transport, is_termux, prefix_dir.as_deref(), home_dir.as_deref()).await?;

    let (listening_ports, ports_unavailable) = read_listening_ports(transport, is_termux).await?;

    let mut installed_software = Vec::new();
    for recipe in recipes {
        if recipe.detect_cmd.trim().is_empty() {
            continue;
        }
        if let Ok(Ok(detect_out)) =
            tokio::time::timeout(Duration::from_secs(10), transport.exec(&recipe.detect_cmd)).await
        {
            if detect_out.exit_code == 0 {
                let version = detect_out
                    .stdout
                    .lines()
                    .map(str::trim)
                    .find(|line| !line.is_empty())
                    .unwrap_or("kurulu")
                    .to_string();

                installed_software.push(InstalledSoftware {
                    recipe_id: recipe.id.clone(),
                    name: recipe.name.clone(),
                    version,
                    protected: true,
                });
            }
        }
    }

    Ok(ServerInventory {
        server_id: server_id.to_string(),
        os_pretty_name,
        kernel,
        arch,
        cpu_cores,
        cpu_usage_pct,
        ram_used_mb,
        ram_total_mb,
        swap_used_mb,
        swap_total_mb,
        disk_used_gb,
        disk_total_gb,
        listening_ports,
        installed_software,
        scanned_at_iso: Utc::now().to_rfc3339(),
        is_termux,
        home_dir,
        prefix_dir,
        ports_unavailable,
        android_version: if is_termux { android_version } else { None },
        device_model: if is_termux { device_model } else { None },
    })
}

/// `/proc/stat` toplam satırının iki örneği arasındaki CPU kullanım yüzdesini hesaplar.
fn parse_cpu_usage(raw: &str) -> Option<f32> {
    let samples: Vec<(u64, u64)> = raw
        .lines()
        .filter_map(|line| line.strip_prefix("cpu "))
        .map(|rest| {
            // user nice system idle iowait irq softirq steal (guest alanları user içinde sayılır)
            let fields: Vec<u64> = rest
                .split_whitespace()
                .take(8)
                .filter_map(|v| v.parse().ok())
                .collect();
            let idle = fields.iter().skip(3).take(2).sum();
            (fields.iter().sum(), idle)
        })
        .collect();
    let [(total_a, idle_a), (total_b, idle_b)] = samples[..] else {
        return None;
    };
    let total = total_b.checked_sub(total_a).filter(|t| *t > 0)?;
    let idle = idle_b.saturating_sub(idle_a).min(total);
    Some((total - idle) as f32 * 100.0 / total as f32)
}

async fn read_memory_stats(
    transport: &dyn SshTransport,
    is_termux: bool,
) -> Result<(u64, u64, u64, u64), SshError> {
    let free_out = transport.exec("LC_ALL=C free -m").await?;
    if free_out.exit_code == 0 {
        let parsed = parse_free_m(&free_out.stdout);
        if parsed.0 > 0 || !is_termux {
            return Ok(parsed);
        }
    }

    if is_termux || free_out.exit_code != 0 {
        if let Ok(meminfo_out) = transport.exec("cat /proc/meminfo").await {
            if meminfo_out.exit_code == 0 || !meminfo_out.stdout.trim().is_empty() {
                let parsed = parse_proc_meminfo(&meminfo_out.stdout);
                if parsed.0 > 0 {
                    return Ok(parsed);
                }
            }
        }
    }

    Ok((0, 0, 0, 0))
}

async fn read_disk_stats(
    transport: &dyn SshTransport,
    is_termux: bool,
    prefix_dir: Option<&str>,
    home_dir: Option<&str>,
) -> Result<(f32, f32), SshError> {
    if is_termux {
        let target = prefix_dir
            .or(home_dir)
            .unwrap_or(DEFAULT_TERMUX_PREFIX);
        let cmd = format!("LC_ALL=C df -k {}", shell_quote(target));
        if let Ok(df_out) = transport.exec(&cmd).await {
            if df_out.exit_code == 0 || !df_out.stdout.trim().is_empty() {
                let parsed = parse_df_k(&df_out.stdout);
                if parsed.0 > 0.0 {
                    return Ok(parsed);
                }
            }
        }
        return Ok((0.0, 0.0));
    }

    let df_out = transport.exec("LC_ALL=C df -BG /").await?;
    let parsed = parse_df_root(&df_out.stdout);
    if parsed.0 > 0.0 {
        return Ok(parsed);
    }

    if let Ok(fallback_out) = transport.exec("LC_ALL=C df -k /").await {
        return Ok(parse_df_k(&fallback_out.stdout));
    }

    Ok((0.0, 0.0))
}

async fn read_listening_ports(
    transport: &dyn SshTransport,
    is_termux: bool,
) -> Result<(Vec<ListeningPort>, bool), SshError> {
    let ss_out = transport.exec("ss -tulpn").await?;
    if ss_out.exit_code != 0 {
        return Ok((Vec::new(), true));
    }

    let combined = format!("{}\n{}", ss_out.stdout, ss_out.stderr).to_ascii_lowercase();
    if combined.contains("permission denied")
        || combined.contains("command not found")
        || combined.contains("not found")
    {
        return Ok((Vec::new(), true));
    }

    let ports = parse_ss_tulpn(&ss_out.stdout);
    if is_termux && ss_out.stdout.trim().is_empty() {
        return Ok((Vec::new(), true));
    }

    Ok((ports, false))
}

fn non_empty_trimmed(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

fn non_empty_opt(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

/// `/etc/os-release` çıktısından `PRETTY_NAME` değerini ayrıştırır.
pub fn parse_os_pretty_name(stdout: &str) -> String {
    for line in stdout.lines() {
        let trimmed = line.trim();
        if let Some(value) = trimmed.strip_prefix("PRETTY_NAME=") {
            let cleaned = value.trim().trim_matches(|c| c == '"' || c == '\'').trim();
            if !cleaned.is_empty() {
                return cleaned.to_string();
            }
        }
    }
    "Bilinmeyen Linux".to_string()
}

/// `free -m` çıktısından `(ram_total_mb, ram_used_mb, swap_total_mb, swap_used_mb)` döndürür.
pub fn parse_free_m(stdout: &str) -> (u64, u64, u64, u64) {
    let mut ram_total = 0;
    let mut ram_used = 0;
    let mut swap_total = 0;
    let mut swap_used = 0;

    for line in stdout.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 3 {
            match parts[0] {
                "Mem:" => {
                    ram_total = parts[1].parse::<u64>().unwrap_or(0);
                    ram_used = parts[2].parse::<u64>().unwrap_or(0);
                }
                "Swap:" => {
                    swap_total = parts[1].parse::<u64>().unwrap_or(0);
                    swap_used = parts[2].parse::<u64>().unwrap_or(0);
                }
                _ => {}
            }
        }
    }

    (ram_total, ram_used, swap_total, swap_used)
}

/// `/proc/meminfo` çıktısından (kB -> MB) `(ram_total_mb, ram_used_mb, swap_total_mb, swap_used_mb)` döndürür.
pub fn parse_proc_meminfo(stdout: &str) -> (u64, u64, u64, u64) {
    let mut mem_total_kb: u64 = 0;
    let mut mem_available_kb: Option<u64> = None;
    let mut mem_free_kb: u64 = 0;
    let mut buffers_kb: u64 = 0;
    let mut cached_kb: u64 = 0;
    let mut swap_total_kb: u64 = 0;
    let mut swap_free_kb: u64 = 0;

    for line in stdout.lines() {
        let mut parts = line.split_whitespace();
        let Some(key) = parts.next() else {
            continue;
        };
        let Some(val_str) = parts.next() else {
            continue;
        };
        let Ok(val) = val_str.parse::<u64>() else {
            continue;
        };
        match key {
            "MemTotal:" => mem_total_kb = val,
            "MemAvailable:" => mem_available_kb = Some(val),
            "MemFree:" => mem_free_kb = val,
            "Buffers:" => buffers_kb = val,
            "Cached:" => cached_kb = val,
            "SwapTotal:" => swap_total_kb = val,
            "SwapFree:" => swap_free_kb = val,
            _ => {}
        }
    }

    let available_kb = mem_available_kb.unwrap_or_else(|| {
        mem_free_kb
            .saturating_add(buffers_kb)
            .saturating_add(cached_kb)
    });
    let ram_used_kb = mem_total_kb.saturating_sub(available_kb);
    let swap_used_kb = swap_total_kb.saturating_sub(swap_free_kb);

    (
        mem_total_kb / 1024,
        ram_used_kb / 1024,
        swap_total_kb / 1024,
        swap_used_kb / 1024,
    )
}

/// `df -BG /` çıktısından `(disk_total_gb, disk_used_gb)` döndürür.
pub fn parse_df_root(stdout: &str) -> (f32, f32) {
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.is_empty() || parts[0].eq_ignore_ascii_case("Filesystem") {
            continue;
        }
        // Satır kök bağlama noktası (`/`) ile bitiyorsa veya standart 6 sütunluysa ayrıştır.
        if parts.len() >= 6 && parts.last() == Some(&"/") {
            let total = parse_gb_value(parts[1]);
            let used = parse_gb_value(parts[2]);
            return (total, used);
        }
        // Uzun LVM aygıt adı nedeniyle satır ikiye bölünmüşse 5 sütunlu satır gelir.
        if parts.len() == 5 && parts.last() == Some(&"/") {
            let total = parse_gb_value(parts[0]);
            let used = parse_gb_value(parts[1]);
            return (total, used);
        }
    }
    (0.0, 0.0)
}

/// POSIX `df -k <yol>` çıktısının son veri satırından `(disk_total_gb, disk_used_gb)` döndürür.
pub fn parse_df_k(stdout: &str) -> (f32, f32) {
    let data_lines: Vec<Vec<&str>> = stdout
        .lines()
        .map(|l| l.split_whitespace().collect::<Vec<&str>>())
        .filter(|parts| {
            !parts.is_empty() && !parts[0].eq_ignore_ascii_case("Filesystem")
        })
        .collect();

    let Some(parts) = data_lines.last() else {
        return (0.0, 0.0);
    };

    // Standart 6 sütun: fs, total_kb, used_kb, avail_kb, use%, mount
    // Bölünmüş 5 sütun: total_kb, used_kb, avail_kb, use%, mount
    let (total_idx, used_idx) = if parts.len() >= 6 {
        (1, 2)
    } else if parts.len() == 5 {
        (0, 1)
    } else {
        return (0.0, 0.0);
    };

    let total_kb = parts[total_idx].parse::<f64>().unwrap_or(0.0);
    let used_kb = parts[used_idx].parse::<f64>().unwrap_or(0.0);
    let total_gb = ((total_kb / 1_048_576.0) * 10.0).round() / 10.0;
    let used_gb = ((used_kb / 1_048_576.0) * 10.0).round() / 10.0;
    (total_gb as f32, used_gb as f32)
}

fn parse_gb_value(raw: &str) -> f32 {
    let numeric = raw.trim().trim_end_matches(|c: char| !c.is_ascii_digit() && c != '.');
    numeric.parse::<f32>().unwrap_or(0.0)
}

/// `ss -tulpn` çıktısından dinleyen port listesini ayrıştırır.
pub fn parse_ss_tulpn(stdout: &str) -> Vec<ListeningPort> {
    let mut ports = Vec::new();

    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        let parts: Vec<&str> = trimmed.split_whitespace().collect();
        if parts.len() < 5 {
            continue;
        }

        let netid = parts[0].to_ascii_lowercase();
        let protocol = if netid.starts_with("tcp") {
            "tcp"
        } else if netid.starts_with("udp") {
            "udp"
        } else {
            continue;
        };

        let local_addr_port = parts[4];
        let Some((bind_address, port_str)) = local_addr_port.rsplit_once(':') else {
            continue;
        };
        let Ok(port) = port_str.parse::<u16>() else {
            continue;
        };

        let process = extract_ss_process_name(trimmed).unwrap_or_else(|| "bilinmiyor".to_string());

        ports.push(ListeningPort {
            port,
            protocol: protocol.to_string(),
            process,
            bind_address: bind_address.to_string(),
        });
    }

    ports
}

fn extract_ss_process_name(line: &str) -> Option<String> {
    let marker = "users:((\"";
    let start_idx = line.find(marker)? + marker.len();
    let rest = &line[start_idx..];
    let end_idx = rest.find('"')?;
    let name = rest[..end_idx].trim();
    if name.is_empty() {
        None
    } else {
        Some(name.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_usage_is_computed_from_two_samples() {
        let raw = "cpu  100 0 100 800 0 0 0 0 0 0\ncpu  130 0 120 940 10 0 0 0 0 0\n";
        assert_eq!(parse_cpu_usage(raw), Some(25.0));
        assert_eq!(parse_cpu_usage(""), None);
    }

    #[test]
    fn test_parse_os_pretty_name() {
        let ubuntu = r#"
NAME="Ubuntu"
VERSION_ID="24.04"
PRETTY_NAME="Ubuntu 24.04.1 LTS"
"#;
        assert_eq!(parse_os_pretty_name(ubuntu), "Ubuntu 24.04.1 LTS");

        let debian = "PRETTY_NAME=\"Debian GNU/Linux 12 (bookworm)\"\nID=debian\n";
        assert_eq!(
            parse_os_pretty_name(debian),
            "Debian GNU/Linux 12 (bookworm)"
        );

        assert_eq!(parse_os_pretty_name("ID=linux\n"), "Bilinmeyen Linux");
    }

    #[test]
    fn test_parse_free_m() {
        let output = r#"
               total        used        free      shared  buff/cache   available
Mem:            3925         842        1512          14        1570        2841
Swap:           2047         128        1919
"#;
        assert_eq!(parse_free_m(output), (3925, 842, 2047, 128));

        let no_swap = "Mem: 1987 412 1100 2 474 1412\nSwap: 0 0 0\n";
        assert_eq!(parse_free_m(no_swap), (1987, 412, 0, 0));
    }

    #[test]
    fn test_parse_proc_meminfo() {
        let meminfo = r#"
MemTotal:        5908480 kB
MemFree:          819200 kB
MemAvailable:    2954240 kB
Buffers:          102400 kB
Cached:          1843200 kB
SwapTotal:       2097152 kB
SwapFree:        1572864 kB
"#;
        assert_eq!(parse_proc_meminfo(meminfo), (5770, 2885, 2048, 512));

        let no_available = r#"
MemTotal:        4194304 kB
MemFree:         1048576 kB
Buffers:          262144 kB
Cached:           786432 kB
SwapTotal:             0 kB
SwapFree:              0 kB
"#;
        assert_eq!(parse_proc_meminfo(no_available), (4096, 2048, 0, 0));
    }

    #[test]
    fn test_parse_env_probe_and_override() {
        let termux_raw = concat!(
            "TERMUX_VERSION=0.118.1\n",
            "PREFIX=/data/data/com.termux/files/usr\n",
            "HOME=/data/data/com.termux/files/home\n",
            "UNAME_O=Android\n",
            "ANDROID_VERSION=13\n",
            "DEVICE_MODEL=POCO M3 Pro 5G\n",
        );
        let probe = parse_env_probe(termux_raw);
        assert!(resolve_is_termux(ServerType::Auto, &probe));
        assert!(!resolve_is_termux(ServerType::Linux, &probe));
        assert!(resolve_is_termux(ServerType::Termux, &EnvProbe::default()));
        assert_eq!(
            format_termux_os_name(Some("13"), Some("POCO M3 Pro 5G")),
            "Termux (Android 13 · POCO M3 Pro 5G)"
        );
        assert_eq!(format_termux_os_name(None, None), "Termux (Android)");
    }

    #[test]
    fn test_parse_df_root() {
        let standard = r#"Filesystem     1G-blocks  Used Available Use% Mounted on
/dev/sda1            40G   12G       27G  31% /
"#;
        assert_eq!(parse_df_root(standard), (40.0, 12.0));

        let wrapped = r#"Filesystem                        1G-blocks  Used Available Use% Mounted on
/dev/mapper/ubuntu--vg-ubuntu--lv
                                        98G   24G       69G  26% /
"#;
        assert_eq!(parse_df_root(wrapped), (98.0, 24.0));
    }

    #[test]
    fn test_parse_df_k_handles_non_root_mount() {
        let android_df = r#"Filesystem      1K-blocks     Used Available Use% Mounted on
/dev/block/dm-8 115343360 44040192  71303168  39% /data
"#;
        assert_eq!(parse_df_k(android_df), (110.0, 42.0));

        let wrapped = r#"Filesystem
/dev/block/bootdevice/by-name/userdata
                115343360 44040192  71303168  39% /data
"#;
        assert_eq!(parse_df_k(wrapped), (110.0, 42.0));
    }

    #[test]
    fn test_parse_ss_tulpn() {
        let output = r#"Netid  State   Recv-Q  Send-Q    Local Address:Port      Peer Address:Port  Process
tcp    LISTEN  0       128             0.0.0.0:22             0.0.0.0:*      users:(("sshd",pid=812,fd=3))
tcp    LISTEN  0       511                   *:80                   *:*      users:(("nginx",pid=1024,fd=6),("nginx",pid=1025,fd=6))
udp    UNCONN  0       0            127.0.0.53%lo:53          0.0.0.0:*      users:(("systemd-resolve",pid=420,fd=13))
tcp    LISTEN  0       128                [::]:443               [::]:*
"#;
        let parsed = parse_ss_tulpn(output);
        assert_eq!(parsed.len(), 4);

        assert_eq!(parsed[0].protocol, "tcp");
        assert_eq!(parsed[0].bind_address, "0.0.0.0");
        assert_eq!(parsed[0].port, 22);
        assert_eq!(parsed[0].process, "sshd");

        assert_eq!(parsed[1].protocol, "tcp");
        assert_eq!(parsed[1].bind_address, "*");
        assert_eq!(parsed[1].port, 80);
        assert_eq!(parsed[1].process, "nginx");

        assert_eq!(parsed[2].protocol, "udp");
        assert_eq!(parsed[2].bind_address, "127.0.0.53%lo");
        assert_eq!(parsed[2].port, 53);
        assert_eq!(parsed[2].process, "systemd-resolve");

        assert_eq!(parsed[3].protocol, "tcp");
        assert_eq!(parsed[3].bind_address, "[::]");
        assert_eq!(parsed[3].port, 443);
        assert_eq!(parsed[3].process, "bilinmiyor");
    }
}
