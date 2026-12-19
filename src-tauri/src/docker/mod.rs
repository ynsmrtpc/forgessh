use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::{DockerContainer, DockerImage, DockerOverview, DockerRunRequest};
use crate::ssh::transport::{CommandOutput, SshError, SshTransport};

/// Termux/Android ortamında Docker Engine modülünün desteklenmediğini bildiren standart hata metni.
pub fn termux_unsupported_error() -> String {
    "Docker Engine Termux/Android ortamında desteklenmez (Linux çekirdek namespace/cgroup desteği gerektirir)."
        .to_string()
}

/// POSIX shell tek tırnak kaçışıyla bir argümanı güvenli biçimde sarar.
pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Konteyner ID veya adının yalnızca güvenli `[a-zA-Z0-9_.-]+` karakterlerinden oluştuğunu doğrular.
pub fn validate_container_ref(container_ref: &str) -> Result<(), String> {
    let trimmed = container_ref.trim();
    if trimmed.is_empty() {
        return Err("Konteyner ID veya adı boş olamaz".to_string());
    }
    if trimmed.starts_with('-') {
        return Err("Konteyner referansı '-' ile başlayamaz".to_string());
    }
    if trimmed.len() > 256 {
        return Err("Konteyner referansı çok uzun".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
    {
        return Err("Geçersiz konteyner ID veya adı: yalnızca [a-zA-Z0-9_.-] karakterlerine izin verilir".to_string());
    }
    Ok(())
}

fn is_permission_denied(stderr: &str, stdout: &str) -> bool {
    let combined = format!("{stderr}\n{stdout}").to_ascii_lowercase();
    combined.contains("permission denied")
        || combined.contains("got permission denied while trying to connect to the docker daemon socket")
}

async fn exec_docker_cmd(transport: &dyn SshTransport, full_cmd: &str) -> Result<CommandOutput, SshError> {
    let out = transport.exec(full_cmd).await?;
    if out.exit_code != 0 && is_permission_denied(&out.stderr, &out.stdout) {
        let sudo_cmd = format!("sudo -n {full_cmd}");
        return transport.exec(&sudo_cmd).await;
    }
    Ok(out)
}

fn format_command_failure(out: &CommandOutput, fallback: &str) -> String {
    let err = out.stderr.trim();
    if !err.is_empty() {
        return err.to_string();
    }
    let msg = out.stdout.trim();
    if !msg.is_empty() {
        return msg.to_string();
    }
    format!("{fallback} (çıkış kodu: {})", out.exit_code)
}

fn now_iso_utc() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let days = (secs / 86_400) as i64;
    let sod = secs % 86_400;
    let hour = sod / 3_600;
    let minute = (sod % 3_600) / 60;
    let second = sod % 60;

    // Howard Hinnant civil-from-days algoritması (UTC)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if month <= 2 { 1 } else { 0 };

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// `docker ps -a --no-trunc --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}\t{{.RunningFor}}'` çıktısını ayrıştırır.
pub fn parse_docker_ps(stdout: &str) -> Vec<DockerContainer> {
    stdout
        .lines()
        .filter(|line| !line.trim().is_empty())
        .filter_map(|line| {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() < 5 {
                return None;
            }
            let raw_id = parts[0].trim().trim_start_matches("sha256:");
            let short_id: String = raw_id.chars().take(12).collect();
            Some(DockerContainer {
                id: short_id,
                name: parts[1].trim().to_string(),
                image: parts[2].trim().to_string(),
                state: parts[3].trim().to_ascii_lowercase(),
                status: parts[4].trim().to_string(),
                ports: parts.get(5).copied().unwrap_or("").trim().to_string(),
                created_at: parts.get(6).copied().unwrap_or("").trim().to_string(),
            })
        })
        .collect()
}

/// `docker images --format '{{.ID}}\t{{.Repository}}\t{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}'` çıktısını ayrıştırır.
pub fn parse_docker_images(stdout: &str) -> Vec<DockerImage> {
    stdout
        .lines()
        .filter(|line| !line.trim().is_empty())
        .filter_map(|line| {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() < 4 {
                return None;
            }
            let raw_id = parts[0].trim().trim_start_matches("sha256:");
            let short_id: String = raw_id.chars().take(12).collect();
            Some(DockerImage {
                id: short_id,
                repository: parts[1].trim().to_string(),
                tag: parts[2].trim().to_string(),
                size: parts[3].trim().to_string(),
                created_since: parts.get(4).copied().unwrap_or("").trim().to_string(),
            })
        })
        .collect()
}

/// Uzak sunucudaki Docker sürümünü, konteynerleri ve yerel imajları toplar.
pub async fn fetch_docker_overview(
    transport: &dyn SshTransport,
    server_id: &str,
) -> Result<DockerOverview, SshError> {
    let version_out = transport.exec("docker --version").await?;
    if version_out.exit_code != 0 {
        return Ok(DockerOverview {
            server_id: server_id.to_string(),
            docker_installed: false,
            docker_version: None,
            containers: Vec::new(),
            images: Vec::new(),
            fetched_at_iso: now_iso_utc(),
        });
    }

    let docker_version = {
        let trimmed = version_out.stdout.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    };

    let ps_cmd = "docker ps -a --no-trunc --format '{{.ID}}\\t{{.Names}}\\t{{.Image}}\\t{{.State}}\\t{{.Status}}\\t{{.Ports}}\\t{{.RunningFor}}'";
    let ps_out = exec_docker_cmd(transport, ps_cmd).await?;
    if ps_out.exit_code != 0 {
        return Err(SshError::CommandFailed(format_command_failure(
            &ps_out,
            "Docker konteyner listesi alınamadı",
        )));
    }

    let images_cmd = "docker images --format '{{.ID}}\\t{{.Repository}}\\t{{.Tag}}\\t{{.Size}}\\t{{.CreatedSince}}'";
    let images_out = exec_docker_cmd(transport, images_cmd).await?;
    if images_out.exit_code != 0 {
        return Err(SshError::CommandFailed(format_command_failure(
            &images_out,
            "Docker imaj listesi alınamadı",
        )));
    }

    Ok(DockerOverview {
        server_id: server_id.to_string(),
        docker_installed: true,
        docker_version,
        containers: parse_docker_ps(&ps_out.stdout),
        images: parse_docker_images(&images_out.stdout),
        fetched_at_iso: now_iso_utc(),
    })
}

/// Konteyner üzerinde yaşam döngüsü işlemi (start, stop, restart, remove) çalıştırır.
pub async fn run_container_action(
    transport: &dyn SshTransport,
    container_id: &str,
    action: &str,
) -> Result<String, String> {
    validate_container_ref(container_id)?;
    let quoted_id = shell_quote(container_id.trim());

    let cmd = match action {
        "start" => format!("docker start {quoted_id}"),
        "stop" => format!("docker stop {quoted_id}"),
        "restart" => format!("docker restart {quoted_id}"),
        "remove" => format!("docker rm -f {quoted_id}"),
        _ => return Err(format!("Desteklenmeyen konteyner işlemi: {action}")),
    };

    let out = exec_docker_cmd(transport, &cmd)
        .await
        .map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_command_failure(&out, "Docker işlemi başarısız"));
    }

    let msg = out.stdout.trim();
    if msg.is_empty() {
        Ok(container_id.trim().to_string())
    } else {
        Ok(msg.to_string())
    }
}

/// Belirtilen konteynerin son N satır logunu (stdout + stderr) döndürür.
pub async fn fetch_container_logs(
    transport: &dyn SshTransport,
    container_id: &str,
    tail: u32,
) -> Result<String, String> {
    validate_container_ref(container_id)?;
    let clamped_tail = tail.clamp(10, 500);
    let cmd = format!(
        "docker logs --tail {} {} 2>&1",
        clamped_tail,
        shell_quote(container_id.trim())
    );

    let out = exec_docker_cmd(transport, &cmd)
        .await
        .map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_command_failure(&out, "Konteyner logları alınamadı"));
    }

    match (out.stdout.trim().is_empty(), out.stderr.trim().is_empty()) {
        (false, true) => Ok(out.stdout),
        (true, false) => Ok(out.stderr),
        (true, true) => Ok(String::new()),
        (false, false) => Ok(format!("{}\n{}", out.stdout.trim_end(), out.stderr.trim_end())),
    }
}

fn validate_restart_policy(policy: &str) -> Result<(), String> {
    let valid = matches!(policy, "no" | "always" | "unless-stopped" | "on-failure")
        || policy
            .strip_prefix("on-failure:")
            .is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()));
    if valid {
        Ok(())
    } else {
        Err(format!("Geçersiz yeniden başlatma politikası: {policy}"))
    }
}

fn push_trimmed_flag_values(args: &mut Vec<String>, flag: &str, values: &[String]) {
    for raw in values {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            args.push(flag.to_string());
            args.push(shell_quote(trimmed));
        }
    }
}

/// `DockerRunRequest` girdisinden shell enjeksiyonuna karşı korumalı `docker run -d` komutu üretir.
pub fn build_docker_run_command(req: &DockerRunRequest) -> Result<String, String> {
    let image = req.image.trim();
    if image.is_empty() {
        return Err("İmaj adı boş olamaz".to_string());
    }
    if image.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("İmaj adı boşluk veya kontrol karakteri içeremez".to_string());
    }

    let mut args = vec!["docker".to_string(), "run".to_string(), "-d".to_string()];

    if let Some(name) = req.name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        validate_container_ref(name)?;
        args.push("--name".to_string());
        args.push(shell_quote(name));
    }

    let restart = req.restart_policy.trim();
    if !restart.is_empty() {
        validate_restart_policy(restart)?;
        args.push("--restart".to_string());
        args.push(shell_quote(restart));
    }

    push_trimmed_flag_values(&mut args, "-p", &req.ports);
    push_trimmed_flag_values(&mut args, "-e", &req.env_vars);
    push_trimmed_flag_values(&mut args, "-v", &req.volumes);

    if let Some(extra) = req.extra_args.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let forbidden = [';', '&', '|', '`', '$', '(', ')', '<', '>', '\n', '\r'];
        if extra.chars().any(|c| forbidden.contains(&c)) {
            return Err("Ek argümanlarda izin verilmeyen kabuk karakteri tespit edildi".to_string());
        }
        for token in extra.split_whitespace() {
            args.push(shell_quote(token));
        }
    }

    args.push(shell_quote(image));
    Ok(args.join(" "))
}

/// Yeni bir Docker konteyneri başlatır ve oluşturulan konteyner ID/çıktısını döndürür.
pub async fn run_new_container(
    transport: &dyn SshTransport,
    req: &DockerRunRequest,
) -> Result<String, String> {
    let cmd = build_docker_run_command(req)?;
    let out = exec_docker_cmd(transport, &cmd)
        .await
        .map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        return Err(format_command_failure(&out, "Konteyner başlatılamadı"));
    }
    Ok(out.stdout.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_docker_ps_parses_tabs_and_shortens_id() {
        let sample = "\
a1b2c3d4e5f67890abcdef1234567890abcdef1234567890abcdef1234567890\tforge-caddy\tcaddy:2.8-alpine\trunning\tUp 3 days\t0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp\t3 days ago
99887766554433221100ffeeddccbbaa\tredis-cache\tredis:7-alpine\texited\tExited (0) 2 hours ago\t\t2 weeks ago
";
        let containers = parse_docker_ps(sample);
        assert_eq!(containers.len(), 2);

        assert_eq!(containers[0].id, "a1b2c3d4e5f6");
        assert_eq!(containers[0].name, "forge-caddy");
        assert_eq!(containers[0].image, "caddy:2.8-alpine");
        assert_eq!(containers[0].state, "running");
        assert_eq!(containers[0].status, "Up 3 days");
        assert_eq!(containers[0].ports, "0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp");
        assert_eq!(containers[0].created_at, "3 days ago");

        assert_eq!(containers[1].id, "998877665544");
        assert_eq!(containers[1].state, "exited");
        assert_eq!(containers[1].ports, "");
        assert_eq!(containers[1].created_at, "2 weeks ago");
    }

    #[test]
    fn parse_docker_images_parses_tab_columns() {
        let sample = "\
sha256:abcdef1234567890\tpostgres\t16-alpine\t241MB\t5 days ago
d4e5f6a7b8c9\tnginx\tlatest\t187MB\t3 weeks ago
";
        let images = parse_docker_images(sample);
        assert_eq!(images.len(), 2);

        assert_eq!(images[0].id, "abcdef123456");
        assert_eq!(images[0].repository, "postgres");
        assert_eq!(images[0].tag, "16-alpine");
        assert_eq!(images[0].size, "241MB");
        assert_eq!(images[0].created_since, "5 days ago");

        assert_eq!(images[1].id, "d4e5f6a7b8c9");
        assert_eq!(images[1].repository, "nginx");
    }

    #[test]
    fn validate_container_ref_rejects_injection_attempts() {
        assert!(validate_container_ref("forge_caddy-01.prod").is_ok());
        assert!(validate_container_ref("a1b2c3d4e5f6").is_ok());

        assert!(validate_container_ref("").is_err());
        assert!(validate_container_ref("   ").is_err());
        assert!(validate_container_ref("-rf").is_err());
        assert!(validate_container_ref("app; rm -rf /").is_err());
        assert!(validate_container_ref("app && whoami").is_err());
        assert!(validate_container_ref("$(id)").is_err());
        assert!(validate_container_ref("app`id`").is_err());
        assert!(validate_container_ref("app\nid").is_err());
    }

    #[test]
    fn build_docker_run_command_escapes_and_validates() {
        let req = DockerRunRequest {
            image: "postgres:16-alpine".to_string(),
            name: Some("pg-main".to_string()),
            ports: vec!["127.0.0.1:5432:5432".to_string()],
            env_vars: vec!["POSTGRES_PASSWORD=o'hara;rm".to_string()],
            volumes: vec!["/srv/pg data:/var/lib/postgresql/data".to_string()],
            restart_policy: "unless-stopped".to_string(),
            extra_args: Some("--memory 512m".to_string()),
        };

        let cmd = build_docker_run_command(&req).expect("komut üretilebilmeli");
        assert_eq!(
            cmd,
            "docker run -d --name 'pg-main' --restart 'unless-stopped' -p '127.0.0.1:5432:5432' -e 'POSTGRES_PASSWORD=o'\\''hara;rm' -v '/srv/pg data:/var/lib/postgresql/data' '--memory' '512m' 'postgres:16-alpine'"
        );

        let empty_image = DockerRunRequest {
            image: "   ".to_string(),
            name: None,
            ports: vec![],
            env_vars: vec![],
            volumes: vec![],
            restart_policy: "no".to_string(),
            extra_args: None,
        };
        assert!(build_docker_run_command(&empty_image).is_err());

        let injected_extra = DockerRunRequest {
            image: "nginx:alpine".to_string(),
            name: None,
            ports: vec![],
            env_vars: vec![],
            volumes: vec![],
            restart_policy: "always".to_string(),
            extra_args: Some("--cpus 1; rm -rf /".to_string()),
        };
        assert!(build_docker_run_command(&injected_extra).is_err());
    }
}
