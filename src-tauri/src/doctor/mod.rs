use crate::models::{AiDoctorDiagnosis, AiDoctorRequest};
use serde::Deserialize;
use std::time::Duration;

const MANUAL_APPROVAL_WARNING: &str =
    "Uyarı: Önerilen komut otomatik olarak çalıştırılmaz; çalıştırmadan önce içeriğini doğrulamanız ve manuel onay vermeniz gerekir.";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawDoctorJson {
    summary: String,
    root_cause: String,
    suggested_command: Option<String>,
    warning: Option<String>,
}

/// Returns at most the last 50 lines of the provided log text.
pub fn tail_50_lines(log: &str) -> String {
    let lines: Vec<&str> = log.lines().collect();
    if lines.len() <= 50 {
        return lines.join("\n");
    }
    lines[lines.len() - 50..].join("\n")
}

fn ensure_manual_warning(custom_warning: Option<String>) -> String {
    match custom_warning {
        Some(w) if !w.trim().is_empty() => {
            let trimmed = w.trim();
            if trimmed.to_lowercase().contains("otomatik")
                && trimmed.to_lowercase().contains("onay")
            {
                trimmed.to_string()
            } else {
                format!("{trimmed} {MANUAL_APPROVAL_WARNING}")
            }
        }
        _ => MANUAL_APPROVAL_WARNING.to_string(),
    }
}

fn strip_markdown_fences(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(after_start) = trimmed.strip_prefix("```") {
        let without_lang = after_start
            .strip_prefix("json")
            .or_else(|| after_start.strip_prefix("JSON"))
            .unwrap_or(after_start)
            .trim_start();
        if let Some(body) = without_lang.strip_suffix("```") {
            return body.trim();
        }
    }
    trimmed
}

fn diagnose_local_heuristic(log_tail: &str, server_os: &str) -> AiDoctorDiagnosis {
    let lower = log_tail.to_lowercase();

    if lower.contains("address already in use")
        || lower.contains("eaddrinuse")
        || lower.contains("failed to bind")
        || (lower.contains("port") && lower.contains("already in use"))
    {
        return AiDoctorDiagnosis {
            summary: format!("Port çakışması tespit edildi ({server_os})."),
            root_cause: "Hedef TCP/UDP portu başka bir aktif servis veya süreç tarafından dinleniyor."
                .to_string(),
            suggested_command: Some("sudo ss -tulnp".to_string()),
            warning: MANUAL_APPROVAL_WARNING.to_string(),
        };
    }

    if lower.contains("could not get lock")
        || lower.contains("unable to acquire the dpkg frontend lock")
        || lower.contains("/var/lib/dpkg/lock")
        || lower.contains("/var/lib/apt/lists/lock")
        || lower.contains("is another process using it")
    {
        return AiDoctorDiagnosis {
            summary: format!("APT/DPKG paket yöneticisi kilidi çakışması ({server_os})."),
            root_cause: "Başka bir apt/dpkg veya unattended-upgrades süreci paket veritabanını kilitli tutuyor."
                .to_string(),
            suggested_command: Some("ps aux | grep -E 'apt|dpkg'".to_string()),
            warning: MANUAL_APPROVAL_WARNING.to_string(),
        };
    }

    if lower.contains("permission denied")
        || lower.contains("operation not permitted")
        || lower.contains("eacces")
        || lower.contains("must be run as root")
        || lower.contains("are you root")
    {
        return AiDoctorDiagnosis {
            summary: format!("Yetki yetersizliği hatası ({server_os})."),
            root_cause: "Komut veya dosya erişimi yönetici (sudo/root) izni ya da uygun dosya sahipliği gerektiriyor."
                .to_string(),
            suggested_command: Some("id && sudo -l".to_string()),
            warning: MANUAL_APPROVAL_WARNING.to_string(),
        };
    }

    if lower.contains("out of memory")
        || lower.contains("cannot allocate memory")
        || lower.contains("oom-killer")
        || lower.contains("killed process")
        || lower.contains("enomem")
    {
        return AiDoctorDiagnosis {
            summary: format!("Bellek yetersizliği / OOM durumu ({server_os})."),
            root_cause: "Sunucuda kullanılabilir RAM ve swap alanı tükendiği için çekirdek süreci sonlandırdı."
                .to_string(),
            suggested_command: Some("free -m && swapon --show".to_string()),
            warning: MANUAL_APPROVAL_WARNING.to_string(),
        };
    }

    if lower.contains("temporary failure in name resolution")
        || lower.contains("could not resolve host")
        || lower.contains("name or service not known")
        || lower.contains("no such host")
        || lower.contains("dns")
    {
        return AiDoctorDiagnosis {
            summary: format!("DNS ad çözümleme hatası ({server_os})."),
            root_cause: "Sunucu alan adlarını IP adresine çözümleyemiyor; /etc/resolv.conf veya systemd-resolved ayarları sorunlu olabilir."
                .to_string(),
            suggested_command: Some("resolvectl status || cat /etc/resolv.conf".to_string()),
            warning: MANUAL_APPROVAL_WARNING.to_string(),
        };
    }

    AiDoctorDiagnosis {
        summary: format!("Genel kurulum veya servis hatası ({server_os})."),
        root_cause: "Son 50 log satırında bilinen standart kalıplarla eşleşmeyen bir çıkış hatası görüldü; servis günlüğü incelenmelidir."
            .to_string(),
        suggested_command: Some("sudo journalctl -xe --no-pager | tail -n 50".to_string()),
        warning: MANUAL_APPROVAL_WARNING.to_string(),
    }
}

fn build_prompts(server_os: &str, trimmed_log: &str, language: Option<&str>) -> (String, String) {
    if language == Some("en") {
        let system_prompt = "You are a Linux (Ubuntu/Debian) system administration assistant. \
            Analyze the last 50 log lines and return ONLY a valid JSON object. \
            JSON fields: summary (string, short summary in English), rootCause (string, root cause in English), \
            suggestedCommand (string or null, a safe single-line diagnostic/fix command), \
            warning (string, safety warning in English; state that the command is never run automatically and needs user approval). \
            Do not add code fences or explanatory text.";
        let user_prompt =
            format!("Target operating system: {server_os}\n\nLast 50 log lines:\n{trimmed_log}");
        return (system_prompt.to_string(), user_prompt);
    }

    let system_prompt = "Sen Linux (Ubuntu/Debian) sistem yöneticisi asistanısın. \
        Verilen son 50 log satırını analiz et ve YALNIZCA geçerli bir JSON nesnesi döndür. \
        JSON alanları: summary (string, Türkçe kısa özet), rootCause (string, Türkçe kök neden), \
        suggestedCommand (string veya null, tek satırlık güvenli teşhis/düzeltme komutu), \
        warning (string, Türkçe güvenlik uyarısı; önerilen komutun otomatik çalıştırılmayacağını ve kullanıcı onayı gerektiğini belirt). \
        Kod bloğu veya açıklama metni ekleme.";

    let user_prompt = format!(
        "Hedef İşletim Sistemi: {server_os}\n\nSon 50 Log Satırı:\n{trimmed_log}"
    );

    (system_prompt.to_string(), user_prompt)
}

fn resolve_ollama_url(endpoint: &str) -> String {
    let base = endpoint.trim().trim_end_matches('/');
    if base.ends_with("/api/chat") || base.ends_with("/v1/chat/completions") {
        base.to_string()
    } else if base.ends_with("/v1") {
        format!("{base}/chat/completions")
    } else {
        format!("{base}/api/chat")
    }
}

fn resolve_openai_compat_url(endpoint: &str) -> String {
    let base = endpoint.trim().trim_end_matches('/');
    if base.ends_with("/v1/chat/completions") || base.ends_with("/chat/completions") {
        base.to_string()
    } else if base.ends_with("/v1") {
        format!("{base}/chat/completions")
    } else {
        format!("{base}/v1/chat/completions")
    }
}

async fn query_llm(req: &AiDoctorRequest, trimmed_log: &str) -> Result<AiDoctorDiagnosis, String> {
    let provider = req.provider.trim().to_lowercase();
    let (system_prompt, user_prompt) = build_prompts(&req.server_os, trimmed_log, req.language.as_deref());

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("HTTP istemcisi başlatılamadı: {e}"))?;

    let content_text: String = if provider == "ollama" {
        let url = resolve_ollama_url(&req.endpoint);
        if url.ends_with("/v1/chat/completions") {
            let payload = serde_json::json!({
                "model": req.model,
                "temperature": 0.2,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": user_prompt }
                ]
            });
            let mut builder = client.post(&url).json(&payload);
            if let Some(key) = &req.api_key {
                if !key.trim().is_empty() {
                    builder = builder.bearer_auth(key.trim());
                }
            }
            let resp = builder
                .send()
                .await
                .map_err(|e| format!("LLM isteği başarısız: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("LLM API hata kodu döndü: {}", resp.status()));
            }
            let json: serde_json::Value = resp
                .json()
                .await
                .map_err(|e| format!("LLM yanıtı JSON olarak okunamadı: {e}"))?;
            json["choices"][0]["message"]["content"]
                .as_str()
                .ok_or_else(|| "LLM yanıtında içerik bulunamadı".to_string())?
                .to_string()
        } else {
            let payload = serde_json::json!({
                "model": req.model,
                "stream": false,
                "format": "json",
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": user_prompt }
                ]
            });
            let resp = client
                .post(&url)
                .json(&payload)
                .send()
                .await
                .map_err(|e| format!("Ollama isteği başarısız: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("Ollama API hata kodu döndü: {}", resp.status()));
            }
            let json: serde_json::Value = resp
                .json()
                .await
                .map_err(|e| format!("Ollama yanıtı JSON olarak okunamadı: {e}"))?;
            json["message"]["content"]
                .as_str()
                .ok_or_else(|| "Ollama yanıtında message.content bulunamadı".to_string())?
                .to_string()
        }
    } else if provider == "lmstudio" || provider == "openai" {
        let url = resolve_openai_compat_url(&req.endpoint);
        let payload = serde_json::json!({
            "model": req.model,
            "temperature": 0.2,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ]
        });
        let mut builder = client.post(&url).json(&payload);
        if let Some(key) = &req.api_key {
            if !key.trim().is_empty() {
                builder = builder.bearer_auth(key.trim());
            }
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| format!("LLM isteği başarısız: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("LLM API hata kodu döndü: {}", resp.status()));
        }
        let json: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("LLM yanıtı JSON olarak okunamadı: {e}"))?;
        json["choices"][0]["message"]["content"]
            .as_str()
            .ok_or_else(|| "LLM yanıtında choices[0].message.content bulunamadı".to_string())?
            .to_string()
    } else {
        return Err(format!("Desteklenmeyen AI sağlayıcısı: {}", req.provider));
    };

    let cleaned = strip_markdown_fences(&content_text);
    let parsed: RawDoctorJson = serde_json::from_str(cleaned)
        .map_err(|e| format!("LLM JSON çıktısı ayrıştırılamadı: {e}"))?;

    Ok(AiDoctorDiagnosis {
        summary: parsed.summary,
        root_cause: parsed.root_cause,
        suggested_command: parsed.suggested_command.filter(|c| !c.trim().is_empty()),
        warning: ensure_manual_warning(parsed.warning),
    })
}

/// Analyzes the last 50 lines of execution logs using either offline heuristics or a configured LLM provider.
pub async fn analyze_logs(req: &AiDoctorRequest) -> Result<AiDoctorDiagnosis, String> {
    let trimmed_log = tail_50_lines(&req.log_tail);
    let provider_lower = req.provider.trim().to_lowercase();

    if req.endpoint.trim().is_empty() || provider_lower == "local-heuristic" {
        return Ok(diagnose_local_heuristic(&trimmed_log, &req.server_os));
    }

    query_llm(req, &trimmed_log).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_request(provider: &str, endpoint: &str, log_tail: &str) -> AiDoctorRequest {
        AiDoctorRequest {
            provider: provider.to_string(),
            endpoint: endpoint.to_string(),
            model: "llama3".to_string(),
            api_key: None,
            log_tail: log_tail.to_string(),
            server_os: "Ubuntu 24.04".to_string(),
            language: None,
        }
    }

    #[test]
    fn prompts_follow_the_requested_language() {
        let (turkish, _) = build_prompts("Ubuntu 24.04", "log", None);
        let (english, user) = build_prompts("Ubuntu 24.04", "log", Some("en"));
        assert!(turkish.contains("Türkçe"));
        assert!(english.contains("in English") && !english.contains("Türkçe"));
        assert!(user.contains("Last 50 log lines"));
    }

    #[test]
    fn tail_50_lines_truncates_older_lines() {
        let lines: Vec<String> = (1..=80).map(|i| format!("satir-{i}")).collect();
        let input = lines.join("\n");
        let tailed = tail_50_lines(&input);
        let result_lines: Vec<&str> = tailed.lines().collect();

        assert_eq!(result_lines.len(), 50);
        assert_eq!(result_lines[0], "satir-31");
        assert_eq!(result_lines[49], "satir-80");
    }

    #[test]
    fn tail_50_lines_keeps_short_input_intact() {
        let input = "satir-1\nsatir-2\nsatir-3";
        assert_eq!(tail_50_lines(input), input);
    }

    #[tokio::test]
    async fn heuristic_detects_port_conflict_when_endpoint_empty() {
        let req = sample_request(
            "openai",
            "",
            "nginx: [emerg] bind() to 0.0.0.0:80 failed (98: Address already in use)",
        );
        let diag = analyze_logs(&req).await.expect("heuristic should succeed");
        assert!(diag.summary.contains("Port çakışması"));
        assert!(diag.suggested_command.as_deref().unwrap_or("").contains("ss -tulnp"));
        assert!(diag.warning.contains("otomatik"));
        assert!(diag.warning.contains("onay"));
    }

    #[tokio::test]
    async fn heuristic_detects_apt_lock_oom_permission_and_dns() {
        let apt_req = sample_request(
            "local-heuristic",
            "http://localhost:11434",
            "E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 1234",
        );
        let apt_diag = analyze_logs(&apt_req).await.unwrap();
        assert!(apt_diag.summary.contains("APT/DPKG"));

        let perm_req = sample_request(
            "local-heuristic",
            "",
            "mkdir: cannot create directory '/etc/app': Permission denied",
        );
        let perm_diag = analyze_logs(&perm_req).await.unwrap();
        assert!(perm_diag.summary.contains("Yetki"));

        let oom_req = sample_request(
            "local-heuristic",
            "",
            "kernel: Out of memory: Killed process 4521 (node)",
        );
        let oom_diag = analyze_logs(&oom_req).await.unwrap();
        assert!(oom_diag.summary.contains("Bellek"));

        let dns_req = sample_request(
            "local-heuristic",
            "",
            "Err:1 http://archive.ubuntu.com Temporary failure in name resolution",
        );
        let dns_diag = analyze_logs(&dns_req).await.unwrap();
        assert!(dns_diag.summary.contains("DNS"));
    }
}
