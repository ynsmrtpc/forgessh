use std::collections::HashSet;
use std::time::Duration;

use chrono::Utc;

use crate::models::{
    DryRunPlan, DryRunStep, InstallLogEvent, PortConflict, QueuePlanItem, RecipeSpec,
    ServerInventory,
};
use crate::ssh::transport::{CancelToken, OutputStream, SshError, SshTransport};

const LOW_RAM_THRESHOLD_MB: u64 = 2048;
const SWAP_RECIPE_ID: &str = "system-swap-2g";
const SWAP_COMMANDS: [&str; 2] = [
    "sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile",
    "grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null",
];
/// Servislerin ayağa kalkması zaman alabildiği için doğrulama birkaç kez denenir.
const VERIFY_ATTEMPTS: usize = 6;
const VERIFY_RETRY_DELAY: Duration = Duration::from_secs(5);

fn suggest_free_port(port: u16, used: &mut HashSet<u16>) -> u16 {
    let preferred = match port {
        80 => Some(8080),
        443 => Some(8443),
        _ => port.checked_add(1000),
    };

    if let Some(candidate) = preferred {
        if !used.contains(&candidate) {
            used.insert(candidate);
            return candidate;
        }
    }

    let mut candidate = port.checked_add(1000).unwrap_or(10000);
    loop {
        if candidate >= 1024 && !used.contains(&candidate) {
            used.insert(candidate);
            return candidate;
        }
        candidate = if candidate == u16::MAX {
            1024
        } else {
            candidate + 1
        };
    }
}

fn port_placeholder(port: u16) -> String {
    format!("{{{{port:{port}}}}}")
}

/// Reçete bu portu `{{port:N}}` ile parametrelediyse port gerçekten değiştirilebilir.
pub fn can_override_port(recipe: &RecipeSpec, port: u16) -> bool {
    let placeholder = port_placeholder(port);
    recipe
        .install_steps
        .iter()
        .any(|step| step.contains(&placeholder))
}

/// Kullanıcının seçtiği portu, yalnızca reçete destekliyorsa döner.
fn effective_port(item: &QueuePlanItem, recipe: Option<&RecipeSpec>, port: u16) -> u16 {
    if !recipe.is_some_and(|spec| can_override_port(spec, port)) {
        return port;
    }
    item.port_overrides.get(&port).copied().unwrap_or(port)
}

fn render_ports(command: &str, item: &QueuePlanItem, spec: &RecipeSpec) -> String {
    spec.ports.iter().fold(command.to_string(), |acc, &port| {
        acc.replace(
            &port_placeholder(port),
            &effective_port(item, Some(spec), port).to_string(),
        )
    })
}

fn resolve_effective_ports(
    item: &QueuePlanItem,
    recipe: Option<&RecipeSpec>,
) -> Vec<u16> {
    let base_ports: &[u16] = if !item.ports.is_empty() {
        &item.ports
    } else if let Some(spec) = recipe {
        &spec.ports
    } else {
        &[]
    };

    let mut effective = Vec::with_capacity(base_ports.len());
    for &port in base_ports {
        let mapped = effective_port(item, recipe, port);
        if !effective.contains(&mapped) {
            effective.push(mapped);
        }
    }
    effective
}

/// Reçetenin Termux/Android platformuyla uyumlu olup olmadığını kontrol eder.
pub fn is_recipe_supported_on_termux(recipe: &RecipeSpec) -> bool {
    recipe.supported_os.iter().any(|os| {
        let lower = os.to_ascii_lowercase();
        lower.contains("termux") || lower.contains("android")
    })
}

/// Termux envanterinde çalıştırılamayacak (uyumsuz) kuyruk öğelerinin adlarını döner.
pub fn find_incompatible_termux_items(
    inventory: &ServerInventory,
    items: &[QueuePlanItem],
    recipes: &[RecipeSpec],
) -> Vec<String> {
    if !inventory.is_termux {
        return Vec::new();
    }

    let mut incompatible = Vec::new();
    for item in items {
        if item.recipe_id == SWAP_RECIPE_ID || item.id == SWAP_RECIPE_ID {
            incompatible.push(format!("{} (Android/Termux swapfile desteklemez)", item.name));
            continue;
        }
        if let Some(spec) = recipes.iter().find(|r| r.id == item.recipe_id) {
            if !is_recipe_supported_on_termux(spec) {
                let label = if item.name.trim().is_empty() {
                    spec.name.as_str()
                } else {
                    item.name.as_str()
                };
                incompatible.push(format!(
                    "{label} (Termux/Android supported_os tanımı yok)"
                ));
            }
        }
    }
    incompatible
}

/// Kuyruktaki öğeler ve sunucu envanteri üzerinden dry-run kurulum planı üretir.
pub fn build_dry_run_plan(
    inventory: &ServerInventory,
    items: &[QueuePlanItem],
    recipes: &[RecipeSpec],
) -> DryRunPlan {
    let mut steps = Vec::with_capacity(items.len() + 1);

    let has_swap_item = items
        .iter()
        .any(|item| item.recipe_id == SWAP_RECIPE_ID || item.id == SWAP_RECIPE_ID);
    let needs_swap = !inventory.is_termux
        && inventory.ram_total_mb <= LOW_RAM_THRESHOLD_MB
        && inventory.swap_total_mb == 0
        && !has_swap_item;

    if needs_swap {
        steps.push(DryRunStep {
            item_id: SWAP_RECIPE_ID.to_string(),
            item_name: "2 GB Swap Alanı Oluştur".to_string(),
            commands: SWAP_COMMANDS.map(str::to_string).to_vec(),
            ports: Vec::new(),
            min_ram_mb: 0,
            injected_by_system: true,
            verify_cmd: None,
        });
    }

    for item in items {
        let recipe = recipes.iter().find(|r| r.id == item.recipe_id);
        let is_termux_blocked = inventory.is_termux
            && (item.recipe_id == SWAP_RECIPE_ID
                || item.id == SWAP_RECIPE_ID
                || recipe.is_some_and(|spec| !is_recipe_supported_on_termux(spec)));

        let commands = if is_termux_blocked {
            Vec::new()
        } else if let Some(custom) = &item.custom_steps {
            custom.clone()
        } else if let Some(spec) = recipe {
            spec.install_steps
                .iter()
                .map(|cmd| render_ports(cmd, item, spec))
                .collect()
        } else {
            Vec::new()
        };

        let verify_cmd = recipe
            .filter(|spec| {
                !is_termux_blocked
                    && item.custom_steps.is_none()
                    && !spec.verify_cmd.trim().is_empty()
            })
            .map(|spec| render_ports(&spec.verify_cmd, item, spec));

        let item_name = if !item.name.trim().is_empty() {
            item.name.clone()
        } else if let Some(spec) = recipe {
            spec.name.clone()
        } else {
            item.recipe_id.clone()
        };

        let ports = resolve_effective_ports(item, recipe);
        let min_ram_mb = recipe.map(|r| r.min_ram_mb).unwrap_or(0);

        steps.push(DryRunStep {
            item_id: item.id.clone(),
            item_name,
            commands,
            ports,
            min_ram_mb,
            injected_by_system: item.injected_by_system,
            verify_cmd,
        });
    }

    let mut used_ports: HashSet<u16> = inventory
        .listening_ports
        .iter()
        .map(|lp| lp.port)
        .collect();
    for step in &steps {
        for &port in &step.ports {
            used_ports.insert(port);
        }
    }

    let mut conflicts = Vec::new();

    for step in &steps {
        for &port in &step.ports {
            if let Some(lp) = inventory.listening_ports.iter().find(|p| p.port == port) {
                let suggested_port = suggest_free_port(port, &mut used_ports);
                conflicts.push(PortConflict {
                    port,
                    source_a: format!("Sunucu ({})", lp.process),
                    source_b: step.item_name.clone(),
                    severity: "high".to_string(),
                    suggested_port,
                });
            }
        }
    }

    for i in 0..steps.len() {
        for j in (i + 1)..steps.len() {
            for &port in &steps[i].ports {
                if steps[j].ports.contains(&port) {
                    let suggested_port = suggest_free_port(port, &mut used_ports);
                    conflicts.push(PortConflict {
                        port,
                        source_a: steps[i].item_name.clone(),
                        source_b: steps[j].item_name.clone(),
                        severity: "high".to_string(),
                        suggested_port,
                    });
                }
            }
        }
    }

    let total_min_ram_mb = steps.iter().map(|s| s.min_ram_mb).sum();
    let mut open_ports: Vec<u16> = steps.iter().flat_map(|s| s.ports.iter().copied()).collect();
    open_ports.sort_unstable();
    open_ports.dedup();

    DryRunPlan {
        server_id: inventory.server_id.clone(),
        steps,
        conflicts,
        total_min_ram_mb,
        swap_recommended: needs_swap,
        open_ports,
    }
}

pub(crate) fn emit_log<F>(
    on_log: &mut F,
    server_id: &str,
    step_index: usize,
    total_steps: usize,
    item_name: &str,
    level: &str,
    line: String,
) where
    F: FnMut(InstallLogEvent),
{
    on_log(InstallLogEvent {
        server_id: server_id.to_string(),
        step_index,
        total_steps,
        item_name: item_name.to_string(),
        level: level.to_string(),
        line,
        timestamp: Utc::now().to_rfc3339(),
    });
}

/// Dry-run planındaki tek bir adımın komutlarını sırasıyla SSH üzerinden yürütür ve kurulumu doğrular.
/// Doğrulanamayan kurulum kuyruğu durdurmaz, `warn` düzeyinde bildirilir.
pub async fn execute_step<F>(
    transport: &dyn SshTransport,
    plan: &DryRunPlan,
    step_index: usize,
    cancel: &CancelToken,
    mut on_log: F,
) -> Result<(), SshError>
where
    F: FnMut(InstallLogEvent) + Send,
{
    let total_steps = plan.steps.len();
    let step = &plan.steps[step_index];
    {
        emit_log(
            &mut on_log,
            &plan.server_id,
            step_index,
            total_steps,
            &step.item_name,
            "info",
            format!(
                "Adım {}/{} başlatılıyor: {}",
                step_index + 1,
                total_steps,
                step.item_name
            ),
        );

        for cmd in &step.commands {
            if cancel.is_requested() {
                return Err(SshError::Cancelled);
            }
            emit_log(
                &mut on_log,
                &plan.server_id,
                step_index,
                total_steps,
                &step.item_name,
                "cmd",
                format!("$ {}", cmd),
            );

            let mut on_line = |stream: OutputStream, line: &str| {
                if line.trim().is_empty() {
                    return;
                }
                let level = match stream {
                    OutputStream::Stdout => "stdout",
                    OutputStream::Stderr => "stderr",
                };
                emit_log(
                    &mut on_log,
                    &plan.server_id,
                    step_index,
                    total_steps,
                    &step.item_name,
                    level,
                    line.to_string(),
                );
            };
            let exit_code = match transport.exec_streaming(cmd, &mut on_line, cancel).await {
                Ok(code) => code,
                Err(SshError::Cancelled) => return Err(SshError::Cancelled),
                Err(err) => {
                    emit_log(
                        &mut on_log,
                        &plan.server_id,
                        step_index,
                        total_steps,
                        &step.item_name,
                        "err",
                        format!("SSH yürütme hatası: {}", err),
                    );
                    return Err(err);
                }
            };

            if exit_code == 0 {
                emit_log(
                    &mut on_log,
                    &plan.server_id,
                    step_index,
                    total_steps,
                    &step.item_name,
                    "ok",
                    "Komut tamamlandı (çıkış kodu: 0)".to_string(),
                );
            } else {
                emit_log(
                    &mut on_log,
                    &plan.server_id,
                    step_index,
                    total_steps,
                    &step.item_name,
                    "err",
                    format!("Komut başarısız (çıkış kodu: {exit_code})"),
                );
                return Err(SshError::CommandFailed(format!(
                    "'{}' adımı başarısız oldu (exit_code={}): {}",
                    step.item_name, exit_code, cmd
                )));
            }
        }
    }

    if let Some(verify_cmd) = &step.verify_cmd {
        let mut log = |level: &str, line: String| {
            emit_log(
                &mut on_log,
                &plan.server_id,
                step_index,
                total_steps,
                &step.item_name,
                level,
                line,
            )
        };
        log("cmd", format!("$ {verify_cmd}"));
        for attempt in 1..=VERIFY_ATTEMPTS {
            if cancel.is_requested() {
                return Err(SshError::Cancelled);
            }
            let output = transport.exec(verify_cmd).await?;
            if output.exit_code == 0 {
                log("ok", "Kurulum doğrulandı".to_string());
                break;
            }
            if attempt < VERIFY_ATTEMPTS {
                tokio::time::sleep(VERIFY_RETRY_DELAY).await;
                continue;
            }
            for line in output.stdout.lines().chain(output.stderr.lines()) {
                if !line.trim().is_empty() {
                    log("stderr", line.to_string());
                }
            }
            log(
                "warn",
                format!(
                    "Kurulum komutları tamamlandı ancak doğrulama başarısız (çıkış kodu: {}). Servisin durumunu kontrol edin.",
                    output.exit_code
                ),
            );
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;
    use crate::models::ListeningPort;

    fn sample_inventory(ram_total_mb: u64, swap_total_mb: u64, ports: Vec<u16>) -> ServerInventory {
        ServerInventory {
            server_id: "srv-1".to_string(),
            os_pretty_name: "Ubuntu 24.04 LTS".to_string(),
            kernel: "6.8.0".to_string(),
            arch: "x86_64".to_string(),
            cpu_cores: 2,
            cpu_usage_pct: Some(12.0),
            ram_used_mb: 512,
            ram_total_mb,
            swap_used_mb: 0,
            swap_total_mb,
            disk_used_gb: 8.0,
            disk_total_gb: 40.0,
            listening_ports: ports
                .into_iter()
                .map(|port| ListeningPort {
                    port,
                    protocol: "tcp".to_string(),
                    process: "nginx".to_string(),
                    bind_address: "0.0.0.0".to_string(),
                })
                .collect(),
            installed_software: Vec::new(),
            scanned_at_iso: "2026-12-14T18:00:00Z".to_string(),
            is_termux: false,
            home_dir: None,
            prefix_dir: None,
            ports_unavailable: false,
            android_version: None,
            device_model: None,
        }
    }

    fn sample_caddy_recipe() -> RecipeSpec {
        RecipeSpec {
            id: "caddy".to_string(),
            name: "Caddy".to_string(),
            category: "web".to_string(),
            description: "Otomatik HTTPS web sunucusu".to_string(),
            supported_os: vec!["ubuntu-22.04".to_string(), "ubuntu-24.04".to_string()],
            min_ram_mb: 128,
            ports: vec![80, 443],
            detect_cmd: "which caddy".to_string(),
            install_steps: vec![
                "apt-get install -y caddy".to_string(),
                "configure {{port:80}} {{port:443}}".to_string(),
            ],
            verify_cmd: "curl localhost:{{port:80}}".to_string(),
            rollback_cmd: "apt-get remove -y caddy".to_string(),
        }
    }

    #[test]
    fn detects_80_and_443_port_conflicts_against_inventory() {
        let inventory = sample_inventory(4096, 1024, vec![22, 80, 443]);
        let recipes = vec![sample_caddy_recipe()];
        let items = vec![QueuePlanItem {
            id: "q-caddy".to_string(),
            recipe_id: "caddy".to_string(),
            name: "Caddy".to_string(),
            ports: vec![80, 443],
            port_overrides: HashMap::new(),
            custom_steps: None,
            injected_by_system: false,
            reason: None,
            ssh_port_after: None,
        }];

        let plan = build_dry_run_plan(&inventory, &items, &recipes);
        assert_eq!(plan.conflicts.len(), 2);
        assert_eq!(plan.conflicts[0].port, 80);
        assert_eq!(plan.conflicts[0].suggested_port, 8080);
        assert_eq!(plan.conflicts[1].port, 443);
        assert_eq!(plan.conflicts[1].suggested_port, 8443);
    }

    #[test]
    fn resolves_conflicts_with_port_overrides() {
        let inventory = sample_inventory(4096, 1024, vec![22, 80, 443]);
        let recipes = vec![sample_caddy_recipe()];
        let mut overrides = HashMap::new();
        overrides.insert(80, 8080);
        overrides.insert(443, 8443);

        let items = vec![QueuePlanItem {
            id: "q-caddy".to_string(),
            recipe_id: "caddy".to_string(),
            name: "Caddy".to_string(),
            ports: vec![80, 443],
            port_overrides: overrides,
            custom_steps: None,
            injected_by_system: false,
            reason: None,
            ssh_port_after: None,
        }];

        let plan = build_dry_run_plan(&inventory, &items, &recipes);
        assert!(plan.conflicts.is_empty());
        assert_eq!(plan.steps[0].ports, vec![8080, 8443]);
        assert_eq!(plan.open_ports, vec![8080, 8443]);
        assert_eq!(plan.steps[0].commands[1], "configure 8080 8443");
        assert_eq!(plan.steps[0].verify_cmd.as_deref(), Some("curl localhost:8080"));
    }

    #[test]
    fn override_is_ignored_when_recipe_cannot_apply_it() {
        let inventory = sample_inventory(4096, 1024, vec![22, 80]);
        let mut recipe = sample_caddy_recipe();
        recipe.install_steps.pop();
        let items = vec![QueuePlanItem {
            id: "q-caddy".to_string(),
            recipe_id: "caddy".to_string(),
            name: "Caddy".to_string(),
            ports: vec![80, 443],
            port_overrides: HashMap::from([(80, 8080)]),
            custom_steps: None,
            injected_by_system: false,
            reason: None,
            ssh_port_after: None,
        }];

        let plan = build_dry_run_plan(&inventory, &items, &[recipe]);
        assert_eq!(plan.steps[0].ports, vec![80, 443]);
        assert_eq!(plan.conflicts.len(), 1);
    }

    struct FailingVerify;

    #[async_trait::async_trait]
    impl SshTransport for FailingVerify {
        async fn connect(
            &mut self,
            _config: &crate::ssh::transport::SshConnectionConfig,
        ) -> Result<(), SshError> {
            Ok(())
        }
        async fn exec(
            &self,
            command: &str,
        ) -> Result<crate::ssh::transport::CommandOutput, SshError> {
            Ok(crate::ssh::transport::CommandOutput {
                stdout: String::new(),
                stderr: String::new(),
                exit_code: i32::from(command.starts_with("curl")),
            })
        }
        async fn disconnect(&mut self) -> Result<(), SshError> {
            Ok(())
        }
        fn is_connected(&self) -> bool {
            true
        }
    }

    #[tokio::test(start_paused = true)]
    async fn failed_verification_is_reported_as_warning_not_success() {
        let inventory = sample_inventory(4096, 1024, vec![22]);
        let items = vec![QueuePlanItem {
            id: "q-caddy".to_string(),
            recipe_id: "caddy".to_string(),
            name: "Caddy".to_string(),
            ports: vec![80, 443],
            port_overrides: HashMap::new(),
            custom_steps: None,
            injected_by_system: false,
            reason: None,
            ssh_port_after: None,
        }];
        let plan = build_dry_run_plan(&inventory, &items, &[sample_caddy_recipe()]);

        let mut levels = Vec::new();
        execute_step(&FailingVerify, &plan, 0, &CancelToken::default(), |ev| levels.push(ev.level))
            .await
            .unwrap();
        assert_eq!(levels.last().map(String::as_str), Some("warn"));
    }

    #[test]
    fn injects_2gb_swap_step_when_low_ram_and_no_swap() {
        let inventory = sample_inventory(1024, 0, vec![22]);
        let recipes = vec![sample_caddy_recipe()];
        let items = vec![QueuePlanItem {
            id: "q-caddy".to_string(),
            recipe_id: "caddy".to_string(),
            name: "Caddy".to_string(),
            ports: vec![80, 443],
            port_overrides: HashMap::new(),
            custom_steps: None,
            injected_by_system: false,
            reason: None,
            ssh_port_after: None,
        }];

        let plan = build_dry_run_plan(&inventory, &items, &recipes);
        assert!(plan.swap_recommended);
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[0].item_id, "system-swap-2g");
        assert!(plan.steps[0].injected_by_system);
        assert!(plan.steps[0].commands[0].contains("fallocate -l 2G /swapfile"));
        assert!(plan.steps[0].commands[1].contains("/etc/fstab"));
    }

    #[test]
    fn skips_swap_injection_and_blocks_linux_recipes_on_termux() {
        let mut inventory = sample_inventory(0, 0, vec![]);
        inventory.is_termux = true;
        inventory.os_pretty_name = "Termux (Android 13)".to_string();

        let caddy = sample_caddy_recipe();
        let termux_node = RecipeSpec {
            id: "termux-node".to_string(),
            name: "Termux Node".to_string(),
            category: "runtime".to_string(),
            description: "Termux pkg".to_string(),
            supported_os: vec!["termux".to_string()],
            min_ram_mb: 128,
            ports: vec![],
            detect_cmd: "command -v node".to_string(),
            install_steps: vec!["pkg install -y nodejs".to_string()],
            verify_cmd: "node -v".to_string(),
            rollback_cmd: "pkg uninstall -y nodejs".to_string(),
        };
        let recipes = vec![caddy, termux_node];
        let items = vec![
            QueuePlanItem {
                id: "q-caddy".to_string(),
                recipe_id: "caddy".to_string(),
                name: "Caddy".to_string(),
                ports: vec![80, 443],
                port_overrides: HashMap::new(),
                custom_steps: None,
                injected_by_system: false,
                reason: None,
                ssh_port_after: None,
            },
            QueuePlanItem {
                id: "q-node".to_string(),
                recipe_id: "termux-node".to_string(),
                name: "Termux Node".to_string(),
                ports: vec![],
                port_overrides: HashMap::new(),
                custom_steps: None,
                injected_by_system: false,
                reason: None,
                ssh_port_after: None,
            },
        ];

        let plan = build_dry_run_plan(&inventory, &items, &recipes);
        assert!(!plan.swap_recommended);
        assert!(!plan.steps.iter().any(|s| s.item_id == "system-swap-2g"));
        assert!(plan.steps[0].commands.is_empty());
        assert_eq!(plan.steps[1].commands, vec!["pkg install -y nodejs"]);

        let incompatible = find_incompatible_termux_items(&inventory, &items, &recipes);
        assert_eq!(incompatible.len(), 1);
        assert!(incompatible[0].contains("Caddy"));
    }
}
