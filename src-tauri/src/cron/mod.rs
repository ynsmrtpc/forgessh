use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;

use crate::models::{CronJob, CronJobInput, CronOverview};
use crate::ssh::transport::{SshError, SshTransport};

const DISABLED_PREFIX: &str = "# [forgessh-disabled] ";

const SPECIAL_SCHEDULES: &[&str] = &[
    "@reboot",
    "@yearly",
    "@annually",
    "@monthly",
    "@weekly",
    "@daily",
    "@midnight",
    "@hourly",
];

const USER_CRONTAB_READ_CMD: &str = "crontab -l 2>/dev/null || true";
const TERMUX_USER_CRONTAB_READ_CMD: &str =
    "command -v crontab >/dev/null 2>&1 && crontab -l 2>/dev/null || true";
const SYSTEM_CRON_D_READ_CMD: &str = r#"for f in /etc/cron.d/*; do [ -f "$f" ] && echo "=== FILE: $(basename "$f") ===" && cat "$f"; done 2>/dev/null || true"#;

/// Cron zamanlama ifadesinin geçerliliğini doğrular.
pub fn validate_schedule(schedule: &str) -> Result<(), String> {
    if schedule.contains('\n') || schedule.contains('\r') {
        return Err("Zamanlama ifadesi satır sonu içeremez.".to_string());
    }
    let trimmed = schedule.trim();
    if trimmed.is_empty() {
        return Err("Zamanlama ifadesi boş olamaz.".to_string());
    }
    if SPECIAL_SCHEDULES.contains(&trimmed) {
        return Ok(());
    }
    let parts: Vec<&str> = trimmed.split_whitespace().collect();
    if parts.len() != 5 {
        return Err(format!(
            "Zamanlama ifadesi 5 alandan veya @daily/@reboot gibi bir takma addan oluşmalıdır (bulunan: {}).",
            parts.len()
        ));
    }
    Ok(())
}

/// Cron komutunun boş olmadığını ve satır sonu içermediğini doğrular.
pub fn validate_command(command: &str) -> Result<(), String> {
    if command.contains('\n') || command.contains('\r') {
        return Err("Komut satır sonu içeremez.".to_string());
    }
    if command.trim().is_empty() {
        return Err("Komut boş olamaz.".to_string());
    }
    Ok(())
}

fn is_env_assignment(line: &str) -> bool {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with('@') {
        return false;
    }
    if let Some((lhs, _)) = trimmed.split_once('=') {
        let key = lhs.trim();
        !key.is_empty()
            && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
            && !key.chars().next().is_some_and(|c| c.is_ascii_digit())
    } else {
        false
    }
}

fn consume_whitespace_token(s: &str) -> Option<(&str, &str)> {
    let trimmed = s.trim_start();
    if trimmed.is_empty() {
        return None;
    }
    match trimmed.find(char::is_whitespace) {
        Some(idx) => Some((&trimmed[..idx], trimmed[idx..].trim_start())),
        None => Some((trimmed, "")),
    }
}

fn split_inline_comment(command_part: &str) -> (String, Option<String>) {
    let mut in_single_quote = false;
    let mut in_double_quote = false;
    let mut escaped = false;
    let mut prev_whitespace = false;

    for (idx, ch) in command_part.char_indices() {
        if escaped {
            escaped = false;
            prev_whitespace = false;
            continue;
        }
        if ch == '\\' && !in_single_quote {
            escaped = true;
            prev_whitespace = false;
            continue;
        }
        if ch == '\'' && !in_double_quote {
            in_single_quote = !in_single_quote;
            prev_whitespace = false;
            continue;
        }
        if ch == '"' && !in_single_quote {
            in_double_quote = !in_double_quote;
            prev_whitespace = false;
            continue;
        }
        if ch == '#' && !in_single_quote && !in_double_quote && prev_whitespace {
            let cmd = command_part[..idx].trim().to_string();
            let comment = command_part[idx + 1..].trim().to_string();
            return (
                cmd,
                if comment.is_empty() {
                    None
                } else {
                    Some(comment)
                },
            );
        }
        prev_whitespace = ch.is_whitespace();
    }

    (command_part.trim().to_string(), None)
}

fn parse_cron_body(body: &str, has_user_column: bool) -> Option<(String, String, Option<String>)> {
    let trimmed = body.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') || is_env_assignment(trimmed) {
        return None;
    }

    let (schedule, mut rest) = if trimmed.starts_with('@') {
        let (tok, after) = consume_whitespace_token(trimmed)?;
        if !SPECIAL_SCHEDULES.contains(&tok) {
            return None;
        }
        (tok.to_string(), after)
    } else {
        let mut cursor = trimmed;
        let mut fields = Vec::with_capacity(5);
        for _ in 0..5 {
            let (tok, after) = consume_whitespace_token(cursor)?;
            fields.push(tok);
            cursor = after;
        }
        (fields.join(" "), cursor)
    };

    if has_user_column {
        let (_user, after_user) = consume_whitespace_token(rest)?;
        rest = after_user;
    }

    if rest.trim().is_empty() {
        return None;
    }

    let (command, comment) = split_inline_comment(rest);
    if command.is_empty() {
        return None;
    }

    Some((schedule, command, comment))
}

/// Kullanıcı crontab çıktısını `CronJob` listesine ayrıştırır; yorum ve ortam değişkeni satırlarını atlar.
pub fn parse_user_crontab(raw: &str) -> Vec<CronJob> {
    let mut jobs = Vec::new();

    for (line_index, line) in raw.lines().enumerate() {
        let (enabled, body) = if let Some(rest) = line.strip_prefix(DISABLED_PREFIX) {
            (false, rest)
        } else {
            (true, line)
        };

        if let Some((schedule, command, comment)) = parse_cron_body(body, false) {
            jobs.push(CronJob {
                id: format!("user-{line_index}"),
                line_index,
                schedule,
                command,
                enabled,
                source: "user-crontab".to_string(),
                comment,
            });
        }
    }

    jobs
}

/// `/etc/cron.d/*` çıktısındaki dosya bloklarını salt-okunur `CronJob` listesine ayrıştırır.
pub fn parse_system_cron_d(raw: &str) -> Vec<CronJob> {
    let mut jobs = Vec::new();
    let mut current_file = String::from("cron.d");
    let mut file_line_index: usize = 0;

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("=== FILE:") {
            if let Some(name) = rest.strip_suffix("===") {
                let clean_name = name.trim();
                if !clean_name.is_empty() {
                    current_file = clean_name.to_string();
                    file_line_index = 0;
                    continue;
                }
            }
        }

        let (enabled, body) = if let Some(rest) = line.strip_prefix(DISABLED_PREFIX) {
            (false, rest)
        } else {
            (true, line)
        };

        if let Some((schedule, command, comment)) = parse_cron_body(body, true) {
            jobs.push(CronJob {
                id: format!("sys-{current_file}-{file_line_index}"),
                line_index: file_line_index,
                schedule,
                command,
                enabled,
                source: format!("/etc/cron.d/{current_file}"),
                comment,
            });
        }

        file_line_index += 1;
    }

    jobs
}

/// Sunucudan kullanıcı crontab'ını ve Linux sunucularda `/etc/cron.d/*` sistem işlerini çeker.
pub async fn fetch_cron_overview(
    transport: &dyn SshTransport,
    server_id: &str,
) -> Result<CronOverview, SshError> {
    fetch_cron_overview_for_platform(transport, server_id, false).await
}

/// Platform farkındalığıyla kullanıcı crontab'ını ve (Termux değilse) `/etc/cron.d/*` sistem işlerini çeker.
pub async fn fetch_cron_overview_for_platform(
    transport: &dyn SshTransport,
    server_id: &str,
    is_termux: bool,
) -> Result<CronOverview, SshError> {
    let read_cmd = if is_termux {
        TERMUX_USER_CRONTAB_READ_CMD
    } else {
        USER_CRONTAB_READ_CMD
    };
    let user_out = transport.exec(read_cmd).await?;
    let system_jobs = if is_termux {
        Vec::new()
    } else {
        let sys_out = transport.exec(SYSTEM_CRON_D_READ_CMD).await?;
        parse_system_cron_d(&sys_out.stdout)
    };

    Ok(CronOverview {
        server_id: server_id.to_string(),
        user_jobs: parse_user_crontab(&user_out.stdout),
        system_jobs,
        fetched_at_iso: chrono::Utc::now().to_rfc3339(),
    })
}

async fn read_user_crontab_lines(transport: &dyn SshTransport) -> Result<Vec<String>, String> {
    let out = transport
        .exec(USER_CRONTAB_READ_CMD)
        .await
        .map_err(|e| e.to_string())?;
    Ok(out.stdout.lines().map(|l| l.to_string()).collect())
}

async fn write_user_crontab(transport: &dyn SshTransport, lines: &[String]) -> Result<(), String> {
    let payload = if lines.is_empty() {
        String::new()
    } else {
        format!("{}\n", lines.join("\n"))
    };
    let encoded = BASE64_STANDARD.encode(payload.as_bytes());
    let cmd = format!(
        "command -v crontab >/dev/null 2>&1 || {{ echo 'crontab bulunamadı (Termux için: pkg install cronie)' >&2; exit 127; }}; printf '%s' '{encoded}' | base64 -d | crontab -"
    );
    let out = transport.exec(&cmd).await.map_err(|e| e.to_string())?;
    if out.exit_code != 0 {
        let err_msg = if out.stderr.trim().is_empty() {
            out.stdout.trim()
        } else {
            out.stderr.trim()
        };
        return Err(format!("Crontab yazılamadı: {err_msg}"));
    }
    Ok(())
}

fn format_cron_line(input: &CronJobInput) -> Result<String, String> {
    validate_schedule(&input.schedule)?;
    validate_command(&input.command)?;

    let schedule = input.schedule.trim();
    let command = input.command.trim();
    let mut line = format!("{schedule} {command}");

    if let Some(comment) = &input.comment {
        if comment.contains('\n') || comment.contains('\r') {
            return Err("Yorum satır sonu içeremez.".to_string());
        }
        let trimmed_comment = comment.trim();
        if !trimmed_comment.is_empty() {
            line.push_str(&format!(" # {trimmed_comment}"));
        }
    }

    if input.enabled {
        Ok(line)
    } else {
        Ok(format!("{DISABLED_PREFIX}{line}"))
    }
}

/// Kullanıcı crontab'ına yeni iş ekler veya belirtilen satırdaki işi günceller.
pub async fn save_cron_job(
    transport: &dyn SshTransport,
    server_id: &str,
    line_index: Option<usize>,
    input: &CronJobInput,
) -> Result<CronOverview, String> {
    let formatted_line = format_cron_line(input)?;
    let mut lines = read_user_crontab_lines(transport).await?;

    match line_index {
        Some(idx) => {
            if idx >= lines.len() {
                return Err(format!("Geçersiz crontab satır indeksi: {idx}"));
            }
            lines[idx] = formatted_line;
        }
        None => {
            lines.push(formatted_line);
        }
    }

    write_user_crontab(transport, &lines).await?;
    fetch_cron_overview(transport, server_id)
        .await
        .map_err(|e| e.to_string())
}

/// Belirtilen satırdaki kullanıcı cron işini duraklatır veya yeniden etkinleştirir.
pub async fn toggle_cron_job(
    transport: &dyn SshTransport,
    server_id: &str,
    line_index: usize,
) -> Result<CronOverview, String> {
    let mut lines = read_user_crontab_lines(transport).await?;
    if line_index >= lines.len() {
        return Err(format!("Geçersiz crontab satır indeksi: {line_index}"));
    }

    if let Some(enabled_line) = lines[line_index].strip_prefix(DISABLED_PREFIX) {
        lines[line_index] = enabled_line.to_string();
    } else {
        lines[line_index] = format!("{DISABLED_PREFIX}{}", lines[line_index]);
    }

    write_user_crontab(transport, &lines).await?;
    fetch_cron_overview(transport, server_id)
        .await
        .map_err(|e| e.to_string())
}

/// Belirtilen satırdaki kullanıcı cron işini crontab'dan siler.
pub async fn delete_cron_job(
    transport: &dyn SshTransport,
    server_id: &str,
    line_index: usize,
) -> Result<CronOverview, String> {
    let mut lines = read_user_crontab_lines(transport).await?;
    if line_index >= lines.len() {
        return Err(format!("Geçersiz crontab satır indeksi: {line_index}"));
    }

    lines.remove(line_index);
    write_user_crontab(transport, &lines).await?;
    fetch_cron_overview(transport, server_id)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ssh::transport::{CommandOutput, SshConnectionConfig};
    use async_trait::async_trait;
    use std::sync::Mutex;

    struct TestCrontabTransport {
        user_crontab: Mutex<String>,
        system_cron_d: String,
    }

    impl TestCrontabTransport {
        fn new(initial_user: &str, system_cron_d: &str) -> Self {
            Self {
                user_crontab: Mutex::new(initial_user.to_string()),
                system_cron_d: system_cron_d.to_string(),
            }
        }
    }

    #[async_trait]
    impl SshTransport for TestCrontabTransport {
        async fn connect(&mut self, _config: &SshConnectionConfig) -> Result<(), SshError> {
            Ok(())
        }

        async fn exec(&self, command: &str) -> Result<CommandOutput, SshError> {
            if command == USER_CRONTAB_READ_CMD || command == TERMUX_USER_CRONTAB_READ_CMD {
                let content = self.user_crontab.lock().unwrap().clone();
                return Ok(CommandOutput {
                    stdout: content,
                    stderr: String::new(),
                    exit_code: 0,
                });
            }
            if command == SYSTEM_CRON_D_READ_CMD {
                return Ok(CommandOutput {
                    stdout: self.system_cron_d.clone(),
                    stderr: String::new(),
                    exit_code: 0,
                });
            }
            if let Some((_, rest)) = command.split_once("printf '%s' '") {
                if let Some((b64, _)) = rest.split_once('\'') {
                    let decoded = BASE64_STANDARD
                        .decode(b64)
                        .map_err(|e| SshError::CommandFailed(e.to_string()))?;
                    let text = String::from_utf8(decoded)
                        .map_err(|e| SshError::CommandFailed(e.to_string()))?;
                    *self.user_crontab.lock().unwrap() = text;
                    return Ok(CommandOutput {
                        stdout: String::new(),
                        stderr: String::new(),
                        exit_code: 0,
                    });
                }
            }
            Err(SshError::CommandFailed(format!("Beklenmeyen komut: {command}")))
        }

        async fn disconnect(&mut self) -> Result<(), SshError> {
            Ok(())
        }

        fn is_connected(&self) -> bool {
            true
        }
    }

    #[test]
    fn validate_schedule_accepts_standard_and_special() {
        for special in SPECIAL_SCHEDULES {
            assert!(validate_schedule(special).is_ok(), "{special} kabul edilmeli");
        }
        assert!(validate_schedule("*/5 * * * *").is_ok());
        assert!(validate_schedule("0 2 * * 1-5").is_ok());

        assert!(validate_schedule("").is_err());
        assert!(validate_schedule("* * *").is_err());
        assert!(validate_schedule("* * * * * *").is_err());
        assert!(validate_schedule("@unknown").is_err());
        assert!(validate_schedule("0 2 * * *\nrm -rf /").is_err());
    }

    #[test]
    fn validate_command_rejects_empty_and_newlines() {
        assert!(validate_command("/usr/local/bin/backup.sh").is_ok());
        assert!(validate_command("").is_err());
        assert!(validate_command("   ").is_err());
        assert!(validate_command("echo ok\necho bad").is_err());
        assert!(validate_command("echo ok\recho bad").is_err());
    }

    #[test]
    fn parse_user_crontab_handles_active_disabled_env_and_comments() {
        let raw = "\
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=ops@example.com
# Normal açıklama satırı

0 3 * * * /usr/local/bin/backup.sh # Günlük yedek
# [forgessh-disabled] */15 * * * * /usr/bin/healthcheck --quiet
@reboot /usr/local/bin/on-boot.sh
";
        let jobs = parse_user_crontab(raw);
        assert_eq!(jobs.len(), 3);

        assert_eq!(jobs[0].id, "user-5");
        assert_eq!(jobs[0].line_index, 5);
        assert_eq!(jobs[0].schedule, "0 3 * * *");
        assert_eq!(jobs[0].command, "/usr/local/bin/backup.sh");
        assert_eq!(jobs[0].comment.as_deref(), Some("Günlük yedek"));
        assert!(jobs[0].enabled);
        assert_eq!(jobs[0].source, "user-crontab");

        assert_eq!(jobs[1].id, "user-6");
        assert_eq!(jobs[1].line_index, 6);
        assert_eq!(jobs[1].schedule, "*/15 * * * *");
        assert_eq!(jobs[1].command, "/usr/bin/healthcheck --quiet");
        assert!(!jobs[1].enabled);

        assert_eq!(jobs[2].id, "user-7");
        assert_eq!(jobs[2].line_index, 7);
        assert_eq!(jobs[2].schedule, "@reboot");
        assert_eq!(jobs[2].command, "/usr/local/bin/on-boot.sh");
        assert!(jobs[2].enabled);
    }

    #[test]
    fn parse_system_cron_d_strips_user_column_and_tracks_sources() {
        let raw = "\
=== FILE: certbot ===
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
# Certbot yenileme
0 */12 * * * root test -x /usr/bin/certbot && certbot -q renew
=== FILE: db-maintenance ===
@daily postgres /usr/local/bin/pg_vacuum.sh # Haftalık bakım
";
        let jobs = parse_system_cron_d(raw);
        assert_eq!(jobs.len(), 2);

        assert_eq!(jobs[0].id, "sys-certbot-3");
        assert_eq!(jobs[0].source, "/etc/cron.d/certbot");
        assert_eq!(jobs[0].schedule, "0 */12 * * *");
        assert_eq!(
            jobs[0].command,
            "test -x /usr/bin/certbot && certbot -q renew"
        );
        assert!(jobs[0].enabled);

        assert_eq!(jobs[1].id, "sys-db-maintenance-0");
        assert_eq!(jobs[1].source, "/etc/cron.d/db-maintenance");
        assert_eq!(jobs[1].schedule, "@daily");
        assert_eq!(jobs[1].command, "/usr/local/bin/pg_vacuum.sh");
        assert_eq!(jobs[1].comment.as_deref(), Some("Haftalık bakım"));
    }

    #[tokio::test]
    async fn save_toggle_delete_preserve_env_and_comments() {
        let initial = "SHELL=/bin/bash\n# Açıklama\n0 1 * * * /usr/bin/echo 'ok'\n";
        let transport = TestCrontabTransport::new(initial, "");

        let after_add = save_cron_job(
            &transport,
            "srv-1",
            None,
            &CronJobInput {
                schedule: "*/10 * * * *".to_string(),
                command: "/usr/bin/curl -fsS https://example.com/ping".to_string(),
                comment: Some("Nabız".to_string()),
                enabled: true,
            },
        )
        .await
        .expect("yeni cron eklenebilmeli");

        assert_eq!(after_add.user_jobs.len(), 2);
        assert_eq!(after_add.user_jobs[1].line_index, 3);
        assert_eq!(after_add.user_jobs[1].comment.as_deref(), Some("Nabız"));

        let after_toggle = toggle_cron_job(&transport, "srv-1", 3)
            .await
            .expect("cron duraklatılabilmeli");
        assert!(!after_toggle.user_jobs[1].enabled);

        let after_untoggle = toggle_cron_job(&transport, "srv-1", 3)
            .await
            .expect("cron yeniden etkinleştirilebilmeli");
        assert!(after_untoggle.user_jobs[1].enabled);

        let after_delete = delete_cron_job(&transport, "srv-1", 2)
            .await
            .expect("cron silinebilmeli");
        assert_eq!(after_delete.user_jobs.len(), 1);
        assert_eq!(after_delete.user_jobs[0].line_index, 2);

        let raw_final = transport.user_crontab.lock().unwrap().clone();
        assert!(raw_final.contains("SHELL=/bin/bash"));
        assert!(raw_final.contains("# Açıklama"));
    }
}
