use std::time::Duration;

use chrono::Utc;

use crate::models::{InstalledSoftware, ListeningPort, RecipeSpec, ServerInventory};
use crate::ssh::transport::{SshError, SshTransport};

/// Sunucu üzerinde salt-okunur (tahribatsız) keşif komutlarını çalıştırarak
/// işletim sistemi, donanım, açık portlar ve kurulu yazılım envanterini toplar.
pub async fn scan_server(
    transport: &dyn SshTransport,
    server_id: &str,
    recipes: &[RecipeSpec],
) -> Result<ServerInventory, SshError> {
    let os_out = transport.exec("cat /etc/os-release").await?;
    let os_pretty_name = parse_os_pretty_name(&os_out.stdout);

    let kernel_out = transport.exec("uname -r").await?;
    let kernel = non_empty_trimmed(&kernel_out.stdout, "bilinmiyor");

    let arch_out = transport.exec("uname -m").await?;
    let arch = non_empty_trimmed(&arch_out.stdout, "bilinmiyor");

    let nproc_out = transport.exec("nproc").await?;
    let cpu_cores = nproc_out.stdout.trim().parse::<u32>().unwrap_or(0);

    let free_out = transport.exec("LC_ALL=C free -m").await?;
    let (ram_total_mb, ram_used_mb, swap_total_mb, swap_used_mb) = parse_free_m(&free_out.stdout);

    let df_out = transport.exec("LC_ALL=C df -BG /").await?;
    let (disk_total_gb, disk_used_gb) = parse_df_root(&df_out.stdout);

    let ss_out = transport.exec("ss -tulpn").await?;
    let listening_ports = parse_ss_tulpn(&ss_out.stdout);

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
        cpu_usage_pct: 0.0,
        ram_used_mb,
        ram_total_mb,
        swap_used_mb,
        swap_total_mb,
        disk_used_gb,
        disk_total_gb,
        listening_ports,
        installed_software,
        scanned_at_iso: Utc::now().to_rfc3339(),
    })
}

fn non_empty_trimmed(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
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
