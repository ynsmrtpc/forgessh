use base64::engine::general_purpose::STANDARD;
use base64::Engine;

use crate::models::{RemoteDirListing, RemoteFileContent, RemoteFileEntry};
use crate::ssh::transport::SshTransport;

const MAX_READ_BYTES: u64 = 524_288;

const PROTECTED_ROOT_PATHS: &[&str] = &[
    "/",
    "/etc",
    "/usr",
    "/var",
    "/home",
    "/root",
    "/bin",
    "/boot",
    "/lib",
    "/data",
    "/data/data",
    "/data/data/com.termux",
    "/data/data/com.termux/files",
    "/data/data/com.termux/files/home",
    "/data/data/com.termux/files/usr",
];

/// Kabuk komutlarına gömülecek yolları tek tırnak ile güvenli şekilde sarmalar.
pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Uzak dosya/dizin yolunun temel güvenlik kurallarına uyduğunu doğrular.
pub fn validate_remote_path(path: &str) -> Result<(), String> {
    if path.is_empty() {
        return Err("Uzak yol boş olamaz".to_string());
    }
    if path.contains('\0') || path.contains('\n') || path.contains('\r') {
        return Err("Uzak yol geçersiz kontrol karakteri içeriyor".to_string());
    }
    if !path.starts_with('/') {
        return Err("Uzak yol '/' ile başlamalıdır".to_string());
    }
    Ok(())
}

fn normalize_posix_path(path: &str) -> String {
    let mut stack: Vec<&str> = Vec::new();
    for seg in path.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                stack.pop();
            }
            s => stack.push(s),
        }
    }
    if stack.is_empty() {
        "/".to_string()
    } else {
        format!("/{}", stack.join("/"))
    }
}

fn ensure_deletable_path(path: &str) -> Result<(), String> {
    validate_remote_path(path)?;
    let normalized = normalize_posix_path(path);
    if PROTECTED_ROOT_PATHS.contains(&normalized.as_str()) {
        return Err(format!(
            "Kritik sistem kök yolu silinemez: '{normalized}'"
        ));
    }
    Ok(())
}

fn split_whitespace_tokens_with_offsets(line: &str) -> Vec<(usize, usize, &str)> {
    let mut tokens = Vec::new();
    let mut in_token = false;
    let mut start = 0;

    for (idx, ch) in line.char_indices() {
        if ch.is_ascii_whitespace() {
            if in_token {
                tokens.push((start, idx, &line[start..idx]));
                in_token = false;
            }
        } else if !in_token {
            start = idx;
            in_token = true;
        }
    }
    if in_token {
        tokens.push((start, line.len(), &line[start..]));
    }
    tokens
}

fn join_remote_path(base_path: &str, name: &str) -> String {
    let trimmed_base = base_path.trim_end_matches('/');
    if trimmed_base.is_empty() {
        format!("/{name}")
    } else {
        format!("{trimmed_base}/{name}")
    }
}

/// `LC_ALL=C ls -la --time-style=long-iso` çıktısını ayrıştırır; önce klasörler sonra dosyalar alfabetik sıralanır.
pub fn parse_ls_la(raw: &str, base_path: &str) -> Vec<RemoteFileEntry> {
    let mut entries = Vec::new();

    for line in raw.lines() {
        let line = line.trim_end_matches(['\r', '\n']);
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with("total ") {
            continue;
        }

        let tokens = split_whitespace_tokens_with_offsets(line);
        if tokens.len() < 8 {
            continue;
        }

        let permissions = tokens[0].2;
        let is_device = permissions.starts_with('c') || permissions.starts_with('b');
        let (size_bytes, date_idx) = if is_device && tokens[4].2.ends_with(',') && tokens.len() >= 9 {
            (0u64, 6usize)
        } else {
            (tokens[4].2.parse::<u64>().unwrap_or(0), 5usize)
        };

        if tokens.len() <= date_idx + 2 {
            continue;
        }

        let date_tok = tokens[date_idx].2;
        let time_tok = tokens[date_idx + 1].2;
        let name_start = tokens[date_idx + 2].0;
        let raw_name = line[name_start..].trim_end();

        let name = if permissions.starts_with('l') {
            raw_name.split(" -> ").next().unwrap_or(raw_name).trim()
        } else {
            raw_name
        };

        if name.is_empty() || name == "." || name == ".." {
            continue;
        }

        let is_dir = permissions.starts_with('d');
        let modified = format!("{date_tok} {time_tok}");
        let path = join_remote_path(base_path, name);

        entries.push(RemoteFileEntry {
            name: name.to_string(),
            path,
            is_dir,
            size_bytes,
            permissions: permissions.to_string(),
            modified,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });

    entries
}

fn format_cmd_err(stdout: &str, stderr: &str, exit_code: i32) -> String {
    let err = stderr.trim();
    if !err.is_empty() {
        return err.to_string();
    }
    let out = stdout.trim();
    if !out.is_empty() {
        return out.to_string();
    }
    format!("Uzak dosya komutu başarısız (çıkış kodu: {exit_code})")
}

/// Uzak dizindeki dosya ve klasörleri listeler.
pub async fn list_remote_dir(
    transport: &dyn SshTransport,
    server_id: &str,
    path: &str,
) -> Result<RemoteDirListing, String> {
    validate_remote_path(path)?;
    let quoted = shell_quote(path);
    let cmd = format!("LC_ALL=C ls -la --time-style=long-iso {quoted}");
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_cmd_err(&out.stdout, &out.stderr, out.exit_code));
    }

    let entries = parse_ls_la(&out.stdout, path);
    Ok(RemoteDirListing {
        server_id: server_id.to_string(),
        path: path.to_string(),
        entries,
    })
}

/// Uzak dosyayı 512 KB boyut sınırı içinde UTF-8 kayıpsız olarak okur.
pub async fn read_remote_file(
    transport: &dyn SshTransport,
    path: &str,
) -> Result<RemoteFileContent, String> {
    validate_remote_path(path)?;
    let quoted = shell_quote(path);

    let stat_cmd = format!("stat -c '%s' {quoted}");
    let stat_out = transport.exec(&stat_cmd).await.map_err(|e| e.to_string())?;
    if stat_out.exit_code != 0 {
        return Err(format_cmd_err(
            &stat_out.stdout,
            &stat_out.stderr,
            stat_out.exit_code,
        ));
    }

    let size_bytes = stat_out
        .stdout
        .trim()
        .parse::<u64>()
        .map_err(|_| format!("Dosya boyutu okunamadı: '{}'", stat_out.stdout.trim()))?;

    if size_bytes > MAX_READ_BYTES {
        return Err(format!(
            "Dosya 512 KB sınırını aşıyor ({size_bytes} bayt)"
        ));
    }

    let read_cmd = format!("base64 -w0 {quoted}");
    let read_out = transport.exec(&read_cmd).await.map_err(|e| e.to_string())?;
    if read_out.exit_code != 0 {
        return Err(format_cmd_err(
            &read_out.stdout,
            &read_out.stderr,
            read_out.exit_code,
        ));
    }

    let compact: String = read_out
        .stdout
        .chars()
        .filter(|c| !c.is_ascii_whitespace())
        .collect();
    let decoded = STANDARD
        .decode(compact.as_bytes())
        .map_err(|e| format!("Base64 çözümleme hatası: {e}"))?;
    let content = String::from_utf8_lossy(&decoded).into_owned();

    Ok(RemoteFileContent {
        path: path.to_string(),
        content,
        size_bytes,
    })
}

/// Uzak dosyaya içerik yazar; `create_backup` etkinse varsa `.forgessh.bak` yedeği alır.
pub async fn write_remote_file(
    transport: &dyn SshTransport,
    path: &str,
    content: &str,
    create_backup: bool,
) -> Result<String, String> {
    validate_remote_path(path)?;
    let quoted = shell_quote(path);

    if create_backup {
        let backup_quoted = shell_quote(&format!("{path}.forgessh.bak"));
        let backup_cmd = format!("[ -f {quoted} ] && cp -p {quoted} {backup_quoted} || true");
        let backup_out = transport
            .exec(&backup_cmd)
            .await
            .map_err(|e| e.to_string())?;
        if backup_out.exit_code != 0 {
            return Err(format_cmd_err(
                &backup_out.stdout,
                &backup_out.stderr,
                backup_out.exit_code,
            ));
        }
    }

    let b64 = STANDARD.encode(content.as_bytes());
    let write_cmd = format!("printf '%s' '{b64}' | base64 -d > {quoted}");
    let write_out = transport.exec(&write_cmd).await.map_err(|e| e.to_string())?;
    if write_out.exit_code != 0 {
        return Err(format_cmd_err(
            &write_out.stdout,
            &write_out.stderr,
            write_out.exit_code,
        ));
    }

    Ok(if create_backup {
        format!("{path} kaydedildi (.forgessh.bak yedeği etkin)")
    } else {
        format!("{path} kaydedildi")
    })
}

/// Uzak sunucuda yeni dizin oluşturur.
pub async fn create_remote_dir(transport: &dyn SshTransport, path: &str) -> Result<(), String> {
    validate_remote_path(path)?;
    let quoted = shell_quote(path);
    let cmd = format!("mkdir -p {quoted}");
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_cmd_err(&out.stdout, &out.stderr, out.exit_code));
    }
    Ok(())
}

/// Kritik sistem kök yollarını koruyarak uzak dosya veya dizini siler.
pub async fn delete_remote_path(transport: &dyn SshTransport, path: &str) -> Result<(), String> {
    ensure_deletable_path(path)?;
    let quoted = shell_quote(path);
    let cmd = format!("rm -rf {quoted}");
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_cmd_err(&out.stdout, &out.stderr, out.exit_code));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_remote_path_checks_constraints() {
        assert!(validate_remote_path("/etc/nginx/nginx.conf").is_ok());
        assert!(validate_remote_path("/").is_ok());

        assert!(validate_remote_path("").is_err());
        assert!(validate_remote_path("etc/nginx").is_err());
        assert!(validate_remote_path("/etc/bad\0path").is_err());
        assert!(validate_remote_path("/etc/bad\npath").is_err());
        assert!(validate_remote_path("/etc/bad\rpath").is_err());
    }

    #[test]
    fn critical_root_paths_cannot_be_deleted() {
        for root in [
            "/",
            "/etc",
            "/etc/",
            "/usr",
            "/var",
            "/home",
            "/root",
            "/bin",
            "/boot",
            "/lib",
            "/var/log/..",
            "/data",
            "/data/data",
            "/data/data/com.termux",
            "/data/data/com.termux/files",
            "/data/data/com.termux/files/home",
            "/data/data/com.termux/files/usr",
            "/data/data/com.termux/files/home/sites/..",
        ] {
            assert!(
                ensure_deletable_path(root).is_err(),
                "{root} silme engeline takılmalı"
            );
        }

        assert!(ensure_deletable_path("/etc/nginx/sites-available/old.conf").is_ok());
        assert!(ensure_deletable_path("/var/www/tmp-release").is_ok());
        assert!(ensure_deletable_path("/home/ubuntu/notes.txt").is_ok());
        assert!(ensure_deletable_path("/data/data/com.termux/files/home/tmp.txt").is_ok());
    }

    #[test]
    fn parse_ls_la_sorts_dirs_first_and_skips_dot_entries() {
        let raw = "\
total 24
drwxr-xr-x 4 root root 4096 2026-04-01 10:15 .
drwxr-xr-x 3 root root 4096 2026-04-01 09:00 ..
-rw-r--r-- 1 root root 1420 2026-04-01 10:12 nginx.conf
drwxr-xr-x 2 root root 4096 2026-04-01 10:10 conf.d
-rw-r--r-- 1 root root  256 2026-04-01 10:14 App Config.yaml
lrwxrwxrwx 1 root root   15 2026-04-01 10:11 current -> /var/www/v1
drwxr-xr-x 2 root root 4096 2026-04-01 10:08 sites-available
";
        let entries = parse_ls_la(raw, "/etc/nginx");
        assert_eq!(entries.len(), 5);

        assert!(entries[0].is_dir);
        assert_eq!(entries[0].name, "conf.d");
        assert_eq!(entries[0].path, "/etc/nginx/conf.d");

        assert!(entries[1].is_dir);
        assert_eq!(entries[1].name, "sites-available");

        assert!(!entries[2].is_dir);
        assert_eq!(entries[2].name, "App Config.yaml");
        assert_eq!(entries[2].size_bytes, 256);
        assert_eq!(entries[2].modified, "2026-04-01 10:14");
        assert_eq!(entries[2].path, "/etc/nginx/App Config.yaml");

        assert!(!entries[3].is_dir);
        assert_eq!(entries[3].name, "current");
        assert_eq!(entries[3].permissions, "lrwxrwxrwx");

        assert!(!entries[4].is_dir);
        assert_eq!(entries[4].name, "nginx.conf");
        assert_eq!(entries[4].size_bytes, 1420);
    }
}
