pub mod cron;
pub mod discovery;
pub mod docker;
pub mod doctor;
pub mod files;
pub mod hardening;
pub mod models;
pub mod planner;
pub mod recipes;
pub mod ssh;
pub mod systemd;
pub mod termux;
pub mod updater;
pub mod updates;
pub mod vault;
pub mod webstack;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use tauri::{Emitter, Manager, State};

use crate::models::{
    AaPanelCredentialsInput, AaPanelInfo, AiDoctorDiagnosis, AiDoctorRequest, AppUpdateCheck,
    AppUpdateInstallResult, CronJobInput, CronOverview, DockerOverview, DockerRunRequest,
    DryRunPlan, HardeningConfig, InstallLogEvent, QueuePlanItem, RecipeSpec, RemoteDirListing,
    RemoteFileContent, ServerInventory, ServerProfile, ServerType, SystemdOverview,
    TermuxActionResult, TermuxDeviceStatus, TermuxServiceLogResult, TermuxServicesResponse,
    UpdateStatus, VaultServerInput, VaultStatus, WebActionResult, WebDbCreateInput, WebSiteConfigResult, WebSiteCreateInput,
    WebStackOverview,
};
use crate::ssh::mock::MockSshTransport;
use crate::ssh::pty::PtyManager;
use crate::ssh::russh_client::RusshTransport;
use crate::ssh::sudo::uses_sudo;
use crate::ssh::transport::{CancelLevel, CancelToken, SshConnectionConfig, SshTransport};
use crate::vault::store::LocalVault;

/// Uygulama genelinde paylaşılan kasa, envanter önbelleği, mock modu ve PTY yöneticisi durumu.
pub struct AppState {
    pub vault: Mutex<LocalVault>,
    pub inventories: Mutex<HashMap<String, ServerInventory>>,
    pub mock_mode: AtomicBool,
    pub pty_manager: PtyManager,
    pub resource_dir: Option<PathBuf>,
    pub queue_cancel: CancelToken,
    /// Aynı anda tek kuyruk çalışır; kilit çalışma boyunca tutulur.
    pub queue_lock: tokio::sync::Mutex<()>,
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

impl AppState {
    /// CLI argümanlarını okuyarak varsayılan uygulama durumunu başlatır.
    pub fn new() -> Self {
        Self::with_vault(LocalVault::load_or_init(), resolve_initial_mock_mode())
    }

    /// Belirtilen kasa ve mock modu ile uygulama durumu oluşturur.
    pub fn with_vault(vault: LocalVault, mock_mode: bool) -> Self {
        Self {
            vault: Mutex::new(vault),
            inventories: Mutex::new(HashMap::new()),
            mock_mode: AtomicBool::new(mock_mode),
            pty_manager: PtyManager::new(),
            resource_dir: None,
            queue_cancel: CancelToken::default(),
            queue_lock: tokio::sync::Mutex::new(()),
        }
    }

    /// Tauri tarafından sağlanan veri ve kaynak dizinleriyle uygulama durumunu başlatır.
    pub fn with_dirs(vault_dir: Option<PathBuf>, resource_dir: Option<PathBuf>) -> Self {
        Self {
            vault: Mutex::new(LocalVault::load_or_init_with_dir(vault_dir)),
            inventories: Mutex::new(HashMap::new()),
            mock_mode: AtomicBool::new(resolve_initial_mock_mode()),
            pty_manager: PtyManager::new(),
            resource_dir,
            queue_cancel: CancelToken::default(),
            queue_lock: tokio::sync::Mutex::new(()),
        }
    }
}

fn resolve_initial_mock_mode() -> bool {
    std::env::args().any(|arg| arg == "--mock")
}

fn make_transport(mock_mode: bool) -> Box<dyn SshTransport> {
    if mock_mode {
        Box::new(MockSshTransport::new())
    } else {
        Box::new(RusshTransport::new())
    }
}

fn persist_observed_host_key(
    state: &AppState,
    server_id: &str,
    observed_fp: Option<String>,
) -> Result<(), String> {
    if state.mock_mode.load(Ordering::Relaxed) {
        return Ok(());
    }
    let Some(fp) = observed_fp.filter(|v| !v.trim().is_empty()) else {
        return Ok(());
    };
    let mut vault = state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
    vault.set_host_key_fingerprint(server_id, &fp)
}

async fn connect_transport_for_server(
    state: &AppState,
    server_id: &str,
) -> Result<Box<dyn SshTransport>, String> {
    let config = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.get_connection_config(server_id)?
    };
    let is_mock = state.mock_mode.load(Ordering::Relaxed);
    let mut transport = make_transport(is_mock);
    transport
        .connect(&config)
        .await
        .map_err(|e| e.to_string())?;
    if let Err(err) = persist_observed_host_key(state, server_id, transport.observed_host_key_fingerprint()) {
        let _ = transport.disconnect().await;
        return Err(err);
    }
    Ok(transport)
}

fn build_web_context(state: &AppState, server_id: &str) -> Result<webstack::WebCallContext, String> {
    let (conn_config, is_termux, (aapanel_api_key, aapanel_port_override, aapanel_use_tls_override)) = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        (
            vault.get_connection_config(server_id)?,
            vault.is_server_termux(server_id)?,
            vault.get_aapanel_credentials(server_id)?,
        )
    };
    Ok(webstack::WebCallContext {
        server_id: server_id.to_string(),
        conn_config,
        is_mock: state.mock_mode.load(Ordering::Relaxed),
        is_termux,
        aapanel_api_key,
        aapanel_port_override,
        aapanel_use_tls_override,
        observed_host_key: Arc::new(Mutex::new(None)),
    })
}

fn persist_web_context_host_key(state: &AppState, ctx: &webstack::WebCallContext) -> Result<(), String> {
    persist_observed_host_key(state, &ctx.server_id, ctx.take_observed_host_key())
}

fn is_server_termux(state: &AppState, server_id: &str) -> Result<bool, String> {
    let vault = state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
    vault.is_server_termux(server_id)
}

fn ensure_not_termux(state: &AppState, server_id: &str, err_msg: String) -> Result<(), String> {
    if is_server_termux(state, server_id)? {
        return Err(err_msg);
    }
    Ok(())
}

fn cache_inventory_and_metadata(state: &AppState, server_id: &str, inventory: &ServerInventory) -> Result<(), String> {
    {
        let mut inventories = state
            .inventories
            .lock()
            .map_err(|e| format!("Envanter kilidi hatası: {e}"))?;
        inventories.insert(server_id.to_string(), inventory.clone());
    }
    {
        let mut vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.update_server_metadata(
            server_id,
            inventory.os_pretty_name.clone(),
            inventory.arch.clone(),
            inventory.ram_total_mb,
            inventory.swap_total_mb,
            true,
            inventory.is_termux,
        );
    }
    Ok(())
}

async fn discover_with_state(state: &AppState, server_id: &str) -> Result<ServerInventory, String> {
    let config = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.get_connection_config(server_id)?
    };
    let recipes = match recipes::load_all_recipes_from(state.resource_dir.as_deref()) {
        Ok(loaded) => loaded,
        Err(err) => {
            eprintln!("[ForgeSSH Discovery] Reçeteler yüklenemedi, yalnızca sistem envanteri taranacak: {err}");
            Vec::new()
        }
    };
    let is_mock = state.mock_mode.load(Ordering::Relaxed);
    let mut transport = make_transport(is_mock);

    transport
        .connect(&config)
        .await
        .map_err(|e| e.to_string())?;
    if let Err(err) = persist_observed_host_key(state, server_id, transport.observed_host_key_fingerprint()) {
        let _ = transport.disconnect().await;
        return Err(err);
    }

    let scan_result = discovery::scanner::scan_server(
        transport.as_ref(),
        server_id,
        &recipes,
        config.server_type,
    )
    .await;
    let _ = transport.disconnect().await;

    let inventory = scan_result.map_err(|e| e.to_string())?;
    cache_inventory_and_metadata(state, server_id, &inventory)?;
    Ok(inventory)
}

async fn get_or_discover_inventory(state: &AppState, server_id: &str) -> Result<ServerInventory, String> {
    let cached = {
        let inventories = state
            .inventories
            .lock()
            .map_err(|e| format!("Envanter kilidi hatası: {e}"))?;
        inventories.get(server_id).cloned()
    };

    if let Some(inventory) = cached {
        return Ok(inventory);
    }

    discover_with_state(state, server_id).await
}

/// Zırhlama adımından sonra yeni ayarlarla ayrı bir SSH oturumu açmayı dener.
/// Giriş başarılıysa zamanlanmış geri almayı iptal edip yeni portu kasaya yazar; değilse eski ayarlara döner.
async fn settle_ssh_guard(
    state: &AppState,
    server_id: &str,
    config: &SshConnectionConfig,
    transport: &dyn SshTransport,
    step_res: Result<(), String>,
    new_port: Option<u16>,
    log: &mut (dyn FnMut(&str, String) + Send),
) -> Result<(), String> {
    let mut login_config = config.clone();
    login_config.port = new_port.unwrap_or(config.port);

    let outcome = match step_res {
        Err(err) => Err(err),
        Ok(()) => {
            log(
                "info",
                format!("Yeni ayarlarla giriş deneniyor (port {})", login_config.port),
            );
            verify_ssh_login(&login_config, state.mock_mode.load(Ordering::Relaxed)).await
        }
    };

    let failure = match outcome {
        Ok(()) => {
            let confirmed = transport
                .exec(hardening::GUARD_CONFIRM_CMD)
                .await
                .is_ok_and(|out| out.exit_code == 0);
            if confirmed {
                if login_config.port != config.port {
                    state
                        .vault
                        .lock()
                        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?
                        .set_server_port(server_id, login_config.port)?;
                }
                log("ok", "Yeni ayarlarla giriş doğrulandı, ayarlar kalıcı".to_string());
                return Ok(());
            }
            "Yeni ayarlar onaylanamadı (geri alma süresi dolmuş olabilir)".to_string()
        }
        Err(err) => err,
    };

    let rolled_back = transport
        .exec(hardening::GUARD_ROLLBACK_CMD)
        .await
        .is_ok_and(|out| out.exit_code == 0);
    let message = if rolled_back {
        format!("{failure}. SSH ve güvenlik duvarı ayarları eski haline döndürüldü.")
    } else {
        format!("{failure}. Eski ayarlar hemen geri yüklenemedi; koruma kurulduysa sunucu en geç 5 dakika içinde kendiliğinden geri dönecek.")
    };
    log("err", message.clone());
    Err(message)
}

async fn verify_ssh_login(config: &SshConnectionConfig, is_mock: bool) -> Result<(), String> {
    const ATTEMPTS: usize = 3;
    let mut last_error = String::new();
    for attempt in 1..=ATTEMPTS {
        let mut probe = make_transport(is_mock);
        match probe.connect(config).await {
            Ok(()) => {
                let _ = probe.disconnect().await;
                return Ok(());
            }
            Err(err) => last_error = err.to_string(),
        }
        if attempt < ATTEMPTS {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        }
    }
    Err(format!(
        "Port {} üzerinden yeni oturum açılamadı ({last_error}). Sağlayıcınızın güvenlik duvarı bu portu engelliyor olabilir",
        config.port
    ))
}

/// Plan sudo gerektiriyorsa, ilk komuttan önce kullanılabildiğini denetler.
async fn check_sudo(transport: &dyn SshTransport, plan: &DryRunPlan) -> Result<(), String> {
    let needed = plan
        .steps
        .iter()
        .flat_map(|step| &step.commands)
        .any(|cmd| uses_sudo(cmd));
    if !needed {
        return Ok(());
    }
    let out = transport
        .exec("sudo -n true")
        .await
        .map_err(|e| e.to_string())?;
    match out.exit_code {
        0 => Ok(()),
        127 => Err("Sunucuda sudo kurulu değil. Terminalde root olarak 'apt-get install sudo' çalıştırıp yeniden deneyin.".to_string()),
        _ => Err(format!(
            "Bu kullanıcı sudo için parola istiyor veya sudo yetkisi yok ({}). Kasa sayfasından sunucuyu düzenleyip sudo parolasını girin.",
            out.stderr.trim()
        )),
    }
}

async fn execute_queue_with_state<F>(
    state: &AppState,
    server_id: &str,
    items: Vec<QueuePlanItem>,
    mut on_log: F,
) -> Result<ServerInventory, String>
where
    F: FnMut(InstallLogEvent) + Send,
{
    let _running = state
        .queue_lock
        .try_lock()
        .map_err(|_| "Başka bir kurulum kuyruğu zaten çalışıyor.".to_string())?;
    let cancel = &state.queue_cancel;
    cancel.reset();

    let recipes = recipes::load_all_recipes_from(state.resource_dir.as_deref())?;
    let inventory = get_or_discover_inventory(state, server_id).await?;
    let incompatible = planner::find_incompatible_termux_items(&inventory, &items, &recipes);
    if !incompatible.is_empty() {
        return Err(format!(
            "Termux sunucuda çalıştırılamayan paketler: {}",
            incompatible.join(", ")
        ));
    }
    let mut plan = planner::build_dry_run_plan(&inventory, &items, &recipes);

    let config = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.get_connection_config(server_id)?
    };
    let is_mock = state.mock_mode.load(Ordering::Relaxed);
    if is_mock {
        // Mock sunucu kurulumları hatırlamadığı için doğrulama komutları anlamlı sonuç vermez.
        for step in &mut plan.steps {
            step.verify_cmd = None;
        }
    }
    let mut transport = make_transport(is_mock);

    transport
        .connect(&config)
        .await
        .map_err(|e| e.to_string())?;
    if let Err(err) = persist_observed_host_key(state, server_id, transport.observed_host_key_fingerprint()) {
        let _ = transport.disconnect().await;
        return Err(err);
    }

    if let Err(err) = check_sudo(transport.as_ref(), &plan).await {
        let _ = transport.disconnect().await;
        return Err(err);
    }

    for step_index in 0..plan.steps.len() {
        let mut step_res = planner::execute_step(transport.as_ref(), &plan, step_index, cancel, &mut on_log)
            .await
            .map_err(|e| e.to_string());

        let item_id = &plan.steps[step_index].item_id;
        if item_id == hardening::DAY0_RECIPE_ID {
            let new_port = items
                .iter()
                .find(|item| &item.id == item_id)
                .and_then(|item| item.ssh_port_after);
            let mut log = |level: &str, line: String| {
                planner::emit_log(
                    &mut on_log,
                    server_id,
                    step_index,
                    plan.steps.len(),
                    &plan.steps[step_index].item_name,
                    level,
                    line,
                )
            };
            step_res = settle_ssh_guard(
                state,
                server_id,
                &config,
                transport.as_ref(),
                step_res,
                new_port,
                &mut log,
            )
            .await;
        }

        if let Err(err) = step_res {
            let _ = transport.disconnect().await;
            return Err(err);
        }
    }

    let scan_result = discovery::scanner::scan_server(
        transport.as_ref(),
        server_id,
        &recipes,
        config.server_type,
    )
    .await;
    let _ = transport.disconnect().await;

    let updated_inventory = scan_result.map_err(|e| e.to_string())?;
    cache_inventory_and_metadata(state, server_id, &updated_inventory)?;
    Ok(updated_inventory)
}

#[derive(Default)]
struct PtyEmitBuffer {
    session_id: Option<String>,
    pending_chunks: Vec<String>,
}

#[tauri::command]
fn ping_backend() -> String {
    "forgessh-core-ready".to_string()
}

#[tauri::command]
fn get_app_version() -> String {
    updater::current_version()
}

#[tauri::command]
async fn check_app_update() -> Result<AppUpdateCheck, String> {
    updater::check_for_update().await
}

#[tauri::command]
fn open_release_url(url: String) -> Result<(), String> {
    updater::open_release_url(&url)
}

#[tauri::command]
async fn download_and_install_update(
    app: tauri::AppHandle,
    download_url: String,
    asset_name: String,
) -> Result<AppUpdateInstallResult, String> {
    let result = updater::download_and_install(&download_url, &asset_name, |event| {
        let _ = app.emit("app-update-progress", event);
    })
    .await?;

    if result.will_exit {
        let app_clone = app.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(450)).await;
            app_clone.exit(0);
        });
    }

    Ok(result)
}

#[tauri::command]
fn get_mock_mode(state: State<'_, AppState>) -> bool {
    state.mock_mode.load(Ordering::Relaxed)
}

#[tauri::command]
fn set_mock_mode(state: State<'_, AppState>, enabled: bool) -> bool {
    state.mock_mode.store(enabled, Ordering::Relaxed);
    enabled
}

#[tauri::command]
fn list_servers(state: State<'_, AppState>) -> Result<Vec<ServerProfile>, String> {
    let vault = state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
    Ok(vault.list_profiles())
}

#[tauri::command]
fn save_server(state: State<'_, AppState>, input: VaultServerInput) -> Result<ServerProfile, String> {
    let mut vault = state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
    vault.save_server(input)
}

#[tauri::command]
fn delete_server(state: State<'_, AppState>, server_id: String) -> Result<(), String> {
    {
        let mut vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.delete_server(&server_id)?;
    }
    if let Ok(mut inventories) = state.inventories.lock() {
        inventories.remove(&server_id);
    }
    Ok(())
}

/// Kullanıcı ekranda gördüğü yeni parmak izini onayladığında çağrılır; sonraki bağlantı yalnızca bu anahtarla kurulur.
#[tauri::command]
fn trust_host_key(
    state: State<'_, AppState>,
    server_id: String,
    fingerprint: String,
) -> Result<(), String> {
    state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?
        .replace_host_key_fingerprint(&server_id, &fingerprint)?;
    // Anahtar değiştiyse sunucu yeniden kurulmuş olabilir; eski envantere göre plan yapılmasın.
    state
        .inventories
        .lock()
        .map_err(|e| format!("Envanter kilidi hatası: {e}"))?
        .remove(&server_id);
    Ok(())
}

#[tauri::command]
async fn discover_server(state: State<'_, AppState>, server_id: String) -> Result<ServerInventory, String> {
    discover_with_state(&state, &server_id).await
}

#[tauri::command]
fn load_recipes(state: State<'_, AppState>) -> Result<Vec<RecipeSpec>, String> {
    recipes::load_all_recipes_from(state.resource_dir.as_deref())
}

#[tauri::command]
async fn build_dry_run_plan(
    state: State<'_, AppState>,
    server_id: String,
    items: Vec<QueuePlanItem>,
) -> Result<DryRunPlan, String> {
    let recipes = recipes::load_all_recipes_from(state.resource_dir.as_deref())?;
    let inventory = get_or_discover_inventory(&state, &server_id).await?;
    Ok(planner::build_dry_run_plan(&inventory, &items, &recipes))
}

#[tauri::command]
async fn execute_queue_plan(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    server_id: String,
    items: Vec<QueuePlanItem>,
) -> Result<ServerInventory, String> {
    execute_queue_with_state(&state, &server_id, items, |event| {
        let _ = app.emit("install-log", event);
    })
    .await
}

/// `force` verilmezse çalışan komut bitince, verilirse komut sonlandırılarak durur.
#[tauri::command]
fn cancel_queue(state: State<'_, AppState>, force: bool) {
    state.queue_cancel.request(if force {
        CancelLevel::Now
    } else {
        CancelLevel::AfterCommand
    });
}

#[tauri::command]
fn vault_status(state: State<'_, AppState>) -> Result<VaultStatus, String> {
    Ok(state
        .vault
        .lock()
        .map_err(|e| format!("Kasa kilidi hatası: {e}"))?
        .status())
}

#[tauri::command]
async fn get_update_status(
    state: State<'_, AppState>,
    server_id: String,
    refresh: bool,
) -> Result<UpdateStatus, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = updates::fetch_update_status(transport.as_ref(), refresh).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
fn generate_hardening_steps(
    state: State<'_, AppState>,
    config: HardeningConfig,
    server_id: Option<String>,
    server_type: Option<ServerType>,
) -> Result<Vec<String>, String> {
    let sid = server_id.ok_or("Zırhlama planı için önce bir sunucu seçin.")?;
    let resolved_is_termux = is_server_termux(&state, &sid)?;
    let context = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        hardening::HardeningContext::from_connection(&vault.get_connection_config(&sid)?)
    };
    let resolved_type = server_type.unwrap_or(ServerType::Auto);
    hardening::generate_hardening_steps_for_type(&config, context, resolved_type, resolved_is_termux)
}

#[tauri::command]
async fn analyze_logs(request: AiDoctorRequest) -> Result<AiDoctorDiagnosis, String> {
    doctor::analyze_logs(&request).await
}

#[tauri::command]
async fn pty_open(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    server_id: String,
    cols: u32,
    rows: u32,
) -> Result<String, String> {
    let config = {
        let vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.get_connection_config(&server_id)?
    };
    let is_mock = state.mock_mode.load(Ordering::Relaxed);

    let emit_buffer = Arc::new(Mutex::new(PtyEmitBuffer::default()));
    let emit_buffer_cb = Arc::clone(&emit_buffer);
    let app_cb = app.clone();

    let (sid, observed_fp) = state
        .pty_manager
        .open_session_with_host_key(&config, is_mock, cols, rows, move |chunk| {
            let sid_opt = {
                let mut guard = emit_buffer_cb.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(ref sid) = guard.session_id {
                    Some(sid.clone())
                } else {
                    guard.pending_chunks.push(chunk.clone());
                    None
                }
            };
            if let Some(sid) = sid_opt {
                let _ = app_cb.emit(
                    "pty-output",
                    serde_json::json!({ "sessionId": sid, "data": chunk }),
                );
            }
        })
        .await
        .map_err(|e| e.to_string())?;

    if let Err(err) = persist_observed_host_key(&state, &server_id, observed_fp) {
        let _ = state.pty_manager.close(&sid).await;
        return Err(err);
    }

    let pending_chunks = {
        let mut guard = emit_buffer.lock().unwrap_or_else(|e| e.into_inner());
        guard.session_id = Some(sid.clone());
        std::mem::take(&mut guard.pending_chunks)
    };
    for chunk in pending_chunks {
        let _ = app.emit(
            "pty-output",
            serde_json::json!({ "sessionId": &sid, "data": chunk }),
        );
    }

    Ok(sid)
}

#[tauri::command]
async fn pty_write(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    state
        .pty_manager
        .write(&session_id, &data)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn pty_resize(
    state: State<'_, AppState>,
    session_id: String,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    state
        .pty_manager
        .resize(&session_id, cols, rows)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn pty_close(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    state
        .pty_manager
        .close(&session_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn docker_list(state: State<'_, AppState>, server_id: String) -> Result<DockerOverview, String> {
    ensure_not_termux(&state, &server_id, docker::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = docker::fetch_docker_overview(transport.as_ref(), &server_id).await;
    let _ = transport.disconnect().await;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
async fn docker_action(
    state: State<'_, AppState>,
    server_id: String,
    container_id: String,
    action: String,
) -> Result<String, String> {
    ensure_not_termux(&state, &server_id, docker::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = docker::run_container_action(transport.as_ref(), &container_id, &action).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn docker_logs(
    state: State<'_, AppState>,
    server_id: String,
    container_id: String,
    tail: Option<u32>,
) -> Result<String, String> {
    ensure_not_termux(&state, &server_id, docker::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = docker::fetch_container_logs(transport.as_ref(), &container_id, tail.unwrap_or(120)).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn docker_run(
    state: State<'_, AppState>,
    server_id: String,
    request: DockerRunRequest,
) -> Result<String, String> {
    ensure_not_termux(&state, &server_id, docker::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = docker::run_new_container(transport.as_ref(), &request).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn cron_list(state: State<'_, AppState>, server_id: String) -> Result<CronOverview, String> {
    let termux = is_server_termux(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = cron::fetch_cron_overview_for_platform(transport.as_ref(), &server_id, termux).await;
    let _ = transport.disconnect().await;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
async fn cron_save(
    state: State<'_, AppState>,
    server_id: String,
    line_index: Option<usize>,
    input: CronJobInput,
) -> Result<CronOverview, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = cron::save_cron_job(transport.as_ref(), &server_id, line_index, &input).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn cron_toggle(
    state: State<'_, AppState>,
    server_id: String,
    line_index: usize,
) -> Result<CronOverview, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = cron::toggle_cron_job(transport.as_ref(), &server_id, line_index).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn cron_delete(
    state: State<'_, AppState>,
    server_id: String,
    line_index: usize,
) -> Result<CronOverview, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = cron::delete_cron_job(transport.as_ref(), &server_id, line_index).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn systemd_list(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<SystemdOverview, String> {
    ensure_not_termux(&state, &server_id, systemd::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = systemd::fetch_systemd_overview(transport.as_ref(), &server_id).await;
    let _ = transport.disconnect().await;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
async fn systemd_action(
    state: State<'_, AppState>,
    server_id: String,
    unit: String,
    action: String,
) -> Result<String, String> {
    ensure_not_termux(&state, &server_id, systemd::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = systemd::run_systemd_action(transport.as_ref(), &unit, &action).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn systemd_logs(
    state: State<'_, AppState>,
    server_id: String,
    unit: String,
    lines: Option<u32>,
) -> Result<String, String> {
    ensure_not_termux(&state, &server_id, systemd::termux_unsupported_error())?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = systemd::fetch_systemd_logs(transport.as_ref(), &unit, lines.unwrap_or(120)).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn termux_get_status(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<TermuxDeviceStatus, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = termux::fetch_termux_status(transport.as_ref()).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn termux_set_wake_lock(
    state: State<'_, AppState>,
    server_id: String,
    enabled: bool,
) -> Result<TermuxActionResult, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = termux::set_wake_lock(transport.as_ref(), enabled).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn termux_list_services(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<TermuxServicesResponse, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = termux::list_services(transport.as_ref()).await;
    let _ = transport.disconnect().await;
    res.map_err(|e| e.to_string())
}

#[tauri::command]
async fn termux_service_action(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    action: String,
) -> Result<TermuxActionResult, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = termux::run_service_action(transport.as_ref(), &name, &action).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn termux_service_logs(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    lines: Option<u32>,
) -> Result<TermuxServiceLogResult, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = termux::fetch_service_logs(transport.as_ref(), &name, lines).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn files_list(
    state: State<'_, AppState>,
    server_id: String,
    path: String,
) -> Result<RemoteDirListing, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = files::list_remote_dir(transport.as_ref(), &server_id, &path).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn files_read(
    state: State<'_, AppState>,
    server_id: String,
    path: String,
) -> Result<RemoteFileContent, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = files::read_remote_file(transport.as_ref(), &path).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn files_write(
    state: State<'_, AppState>,
    server_id: String,
    path: String,
    content: String,
    create_backup: Option<bool>,
) -> Result<String, String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = files::write_remote_file(
        transport.as_ref(),
        &path,
        &content,
        create_backup.unwrap_or(true),
    )
    .await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn files_mkdir(
    state: State<'_, AppState>,
    server_id: String,
    path: String,
) -> Result<(), String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = files::create_remote_dir(transport.as_ref(), &path).await;
    let _ = transport.disconnect().await;
    res
}

#[tauri::command]
async fn files_delete(
    state: State<'_, AppState>,
    server_id: String,
    path: String,
) -> Result<(), String> {
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = files::delete_remote_path(transport.as_ref(), &path).await;
    let _ = transport.disconnect().await;
    res
}

async fn web_get_overview_with_state(
    state: &AppState,
    server_id: &str,
) -> Result<WebStackOverview, String> {
    let ctx = build_web_context(state, server_id)?;
    let mut transport = connect_transport_for_server(state, server_id).await?;
    let res = webstack::get_overview(transport.as_ref(), &ctx).await;
    let _ = transport.disconnect().await;
    if let Ok(ref overview) = res {
        if let Some(ref panel) = overview.aapanel {
            if let Ok(mut vault) = state.vault.lock() {
                vault.update_aapanel_metadata(server_id, panel.port, Some(panel.use_tls));
            }
        }
    }
    let _ = persist_web_context_host_key(state, &ctx);
    res
}

#[tauri::command]
async fn web_get_overview(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<WebStackOverview, String> {
    web_get_overview_with_state(&state, &server_id).await
}

#[tauri::command]
async fn web_save_aapanel_config(
    state: State<'_, AppState>,
    input: AaPanelCredentialsInput,
) -> Result<AaPanelInfo, String> {
    let server_id = input.server_id.trim().to_string();
    let trimmed_key = input.api_key.trim().to_string();
    {
        let mut vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        let (existing_key, _, _) = vault.get_aapanel_credentials(&server_id)?;
        if trimmed_key.is_empty() && existing_key.is_none() {
            return Err("aaPanel API anahtarı boş olamaz.".to_string());
        }
        vault.save_aapanel_credentials(
            &server_id,
            if trimmed_key.is_empty() {
                None
            } else {
                Some(trimmed_key)
            },
            input.port,
            input.use_tls,
        )?;
    }

    let ctx = build_web_context(&state, &server_id)?;
    match connect_transport_for_server(&state, &server_id).await {
        Ok(mut transport) => {
            let res = webstack::probe_aapanel_info(transport.as_ref(), &ctx).await;
            let _ = transport.disconnect().await;
            let _ = persist_web_context_host_key(&state, &ctx);
            match res {
                Ok(info) => {
                    if let Ok(mut vault) = state.vault.lock() {
                        vault.update_aapanel_metadata(&server_id, info.port, Some(info.use_tls));
                    }
                    Ok(info)
                }
                Err(err) => Ok(AaPanelInfo {
                    detected: false,
                    port: input.port,
                    use_tls: input.use_tls.unwrap_or(false),
                    version: None,
                    has_entrance_path: false,
                    api_enabled: false,
                    api_key_configured: true,
                    panel_status: None,
                    tunnel_ready: false,
                    warning: Some(format!(
                        "API anahtarı şifreli kasaya kaydedildi, ancak panel doğrulanamadı: {err}"
                    )),
                }),
            }
        }
        Err(err) => Ok(AaPanelInfo {
            detected: false,
            port: input.port,
            use_tls: input.use_tls.unwrap_or(false),
            version: None,
            has_entrance_path: false,
            api_enabled: false,
            api_key_configured: true,
            panel_status: None,
            tunnel_ready: false,
            warning: Some(format!(
                "API anahtarı şifreli kasaya kaydedildi, ancak SSH bağlantısı kurulamadı: {err}"
            )),
        }),
    }
}

#[tauri::command]
async fn web_clear_aapanel_config(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<AaPanelInfo, String> {
    {
        let mut vault = state
            .vault
            .lock()
            .map_err(|e| format!("Kasa kilidi hatası: {e}"))?;
        vault.clear_aapanel_credentials(&server_id)?;
    }

    let ctx = build_web_context(&state, &server_id)?;
    if let Ok(mut transport) = connect_transport_for_server(&state, &server_id).await {
        let res = webstack::probe_aapanel_info(transport.as_ref(), &ctx).await;
        let _ = transport.disconnect().await;
        let _ = persist_web_context_host_key(&state, &ctx);
        if let Ok(info) = res {
            return Ok(info);
        }
    }

    Ok(AaPanelInfo {
        detected: false,
        port: None,
        use_tls: false,
        version: None,
        has_entrance_path: false,
        api_enabled: false,
        api_key_configured: false,
        panel_status: None,
        tunnel_ready: false,
        warning: None,
    })
}

#[tauri::command]
async fn web_site_create(
    state: State<'_, AppState>,
    input: WebSiteCreateInput,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &input.server_id)?;
    let mut transport = connect_transport_for_server(&state, &input.server_id).await?;
    let res = webstack::site_create(transport.as_ref(), &ctx, &input).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_site_toggle(
    state: State<'_, AppState>,
    server_id: String,
    id: String,
    enabled: bool,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::site_toggle(transport.as_ref(), &ctx, &id, enabled).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_site_delete(
    state: State<'_, AppState>,
    server_id: String,
    id: String,
    delete_files: bool,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::site_delete(transport.as_ref(), &ctx, &id, delete_files).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_site_get_config(
    state: State<'_, AppState>,
    server_id: String,
    id: String,
) -> Result<WebSiteConfigResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::site_get_config(transport.as_ref(), &ctx, &id).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_db_create(
    state: State<'_, AppState>,
    input: WebDbCreateInput,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &input.server_id)?;
    let mut transport = connect_transport_for_server(&state, &input.server_id).await?;
    let res = webstack::db_create(transport.as_ref(), &ctx, &input).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_db_delete(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    username: Option<String>,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::db_delete(transport.as_ref(), &ctx, &name, username.as_deref()).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_db_backup(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::db_backup(transport.as_ref(), &ctx, &name).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_ssl_renew(
    state: State<'_, AppState>,
    server_id: String,
    domain: String,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::ssl_renew(transport.as_ref(), &ctx, &domain).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_ftp_create(
    state: State<'_, AppState>,
    server_id: String,
    username: String,
    password: Option<String>,
    path: Option<String>,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::ftp_create(
        transport.as_ref(),
        &ctx,
        &username,
        password.as_deref(),
        path.as_deref(),
    )
    .await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_ftp_delete(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::ftp_delete(transport.as_ref(), &ctx, &name).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_pm2_action(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    action: String,
) -> Result<WebActionResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::pm2_action(transport.as_ref(), &ctx, &name, &action).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[tauri::command]
async fn web_pm2_logs(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    lines: Option<u32>,
) -> Result<WebSiteConfigResult, String> {
    let ctx = build_web_context(&state, &server_id)?;
    let mut transport = connect_transport_for_server(&state, &server_id).await?;
    let res = webstack::pm2_logs(transport.as_ref(), &ctx, &name, lines).await;
    let _ = transport.disconnect().await;
    persist_web_context_host_key(&state, &ctx)?;
    res
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let resource_dir = app.path().resource_dir().ok();
            let vault_dir = app.path().app_local_data_dir().ok();
            app.manage(AppState::with_dirs(vault_dir, resource_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping_backend,
            get_app_version,
            check_app_update,
            open_release_url,
            download_and_install_update,
            get_mock_mode,
            set_mock_mode,
            list_servers,
            save_server,
            delete_server,
            trust_host_key,
            discover_server,
            load_recipes,
            build_dry_run_plan,
            execute_queue_plan,
            cancel_queue,
            vault_status,
            get_update_status,
            generate_hardening_steps,
            analyze_logs,
            pty_open,
            pty_write,
            pty_resize,
            pty_close,
            docker_list,
            docker_action,
            docker_logs,
            docker_run,
            cron_list,
            cron_save,
            cron_toggle,
            cron_delete,
            systemd_list,
            systemd_action,
            systemd_logs,
            termux_get_status,
            termux_set_wake_lock,
            termux_list_services,
            termux_service_action,
            termux_service_logs,
            files_list,
            files_read,
            files_write,
            files_mkdir,
            files_delete,
            web_get_overview,
            web_save_aapanel_config,
            web_clear_aapanel_config,
            web_site_create,
            web_site_toggle,
            web_site_delete,
            web_site_get_config,
            web_db_create,
            web_db_delete,
            web_db_backup,
            web_ssl_renew,
            web_ftp_create,
            web_ftp_delete,
            web_pm2_action,
            web_pm2_logs,
        ])
        .run(tauri::generate_context!())
        .expect("ForgeSSH Tauri uygulaması başlatılamadı");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SshAuthKind;
    use std::fs;
    use std::path::PathBuf;
    use uuid::Uuid;

    fn temp_test_state(mock_mode: bool) -> (AppState, PathBuf) {
        let dir = std::env::temp_dir().join(format!("forgessh-lib-test-{}", Uuid::new_v4()));
        let vault = LocalVault::load_or_init_at(dir.clone()).expect("test kasası oluşturulabilmeli");
        (AppState::with_vault(vault, mock_mode), dir)
    }

    fn save_test_server(state: &AppState) -> ServerProfile {
        state
            .vault
            .lock()
            .unwrap()
            .save_server(VaultServerInput {
                id: None,
                name: "test-ubuntu-01".to_string(),
                host: "10.42.10.14".to_string(),
                port: 22,
                username: "ubuntu".to_string(),
                auth_kind: SshAuthKind::KeyFile,
                server_type: ServerType::Auto,
                private_key_path: Some("~/.ssh/id_ed25519".to_string()),
                password: None,
                sudo_password: None,
            })
            .expect("test sunucusu kaydedilebilmeli")
    }

    #[test]
    fn ping_and_mock_mode_defaults() {
        assert_eq!(ping_backend(), "forgessh-core-ready");
        assert!(!resolve_initial_mock_mode());

        let (state, dir) = temp_test_state(resolve_initial_mock_mode());
        assert!(!state.mock_mode.load(Ordering::Relaxed));
        assert!(state.vault.lock().unwrap().list_profiles().is_empty());

        state.mock_mode.store(true, Ordering::Relaxed);
        assert!(state.mock_mode.load(Ordering::Relaxed));
        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn discover_and_execute_queue_updates_inventory_and_emits_logs() {
        let (state, dir) = temp_test_state(true);
        let server = save_test_server(&state);

        let inventory = discover_with_state(&state, &server.id)
            .await
            .expect("mock keşif başarılı olmalı");
        assert_eq!(inventory.server_id, server.id);
        assert!(inventory.os_pretty_name.contains("Ubuntu"));
        assert!(!inventory.listening_ports.is_empty());

        let recipes = recipes::load_all_recipes().expect("reçeteler okunabilmeli");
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
        let plan = planner::build_dry_run_plan(&inventory, &items, &recipes);
        assert!(!plan.steps.is_empty());

        let mut logs = Vec::new();
        let updated = execute_queue_with_state(&state, &server.id, items, |ev| logs.push(ev))
            .await
            .expect("mock kuyruk yürütme başarılı olmalı");

        assert_eq!(updated.server_id, server.id);
        assert!(!logs.is_empty());

        let profiles = state.vault.lock().unwrap().list_profiles();
        let prod = profiles.iter().find(|p| p.id == server.id).unwrap();
        assert!(prod.connected);

        let _ = fs::remove_dir_all(dir);
    }

    fn hardening_item(steps: Vec<String>, port: Option<u16>) -> QueuePlanItem {
        QueuePlanItem {
            id: hardening::DAY0_RECIPE_ID.to_string(),
            recipe_id: hardening::DAY0_RECIPE_ID.to_string(),
            name: "İlk Gün Zırhlama".to_string(),
            ports: vec![],
            port_overrides: HashMap::new(),
            custom_steps: Some(steps),
            injected_by_system: false,
            reason: None,
            ssh_port_after: port,
        }
    }

    #[tokio::test]
    async fn hardening_updates_vault_port_only_after_success() {
        let (state, dir) = temp_test_state(true);
        let server = save_test_server(&state);
        let saved_port = || state.vault.lock().unwrap().get_connection_config(&server.id).unwrap().port;
        let original = saved_port();

        let failing = hardening_item(vec!["bilinmeyen-komut".to_string()], Some(2222));
        execute_queue_with_state(&state, &server.id, vec![failing], |_| {})
            .await
            .expect_err("başarısız zırhlama hata dönmeli");
        assert_eq!(saved_port(), original);

        let passing = hardening_item(vec!["sudo systemctl daemon-reload".to_string()], Some(2222));
        execute_queue_with_state(&state, &server.id, vec![passing], |_| {})
            .await
            .expect("zırhlama başarılı olmalı");
        assert_eq!(saved_port(), 2222);

        let _ = fs::remove_dir_all(dir);
    }

    /// Gerçek bir sunucuda kuyruğu çalıştırır. Örnek:
    /// `FORGESSH_E2E_SERVER='{"name":..}' FORGESSH_E2E_ITEMS='[..]' cargo test e2e -- --ignored --nocapture`
    /// `FORGESSH_E2E_HARDENING` verilirse ilk sıraya üretilen zırhlama planı eklenir.
    #[tokio::test]
    #[ignore = "gerçek SSH sunucusu gerektirir"]
    async fn e2e_queue_on_real_server() {
        let env = |key: &str| std::env::var(key).ok().filter(|v| !v.is_empty());
        let (state, dir) = temp_test_state(false);
        let input: VaultServerInput =
            serde_json::from_str(&env("FORGESSH_E2E_SERVER").expect("FORGESSH_E2E_SERVER")).unwrap();
        let server = state.vault.lock().unwrap().save_server(input).unwrap();
        let mut items: Vec<QueuePlanItem> = env("FORGESSH_E2E_ITEMS")
            .map(|raw| serde_json::from_str(&raw).unwrap())
            .unwrap_or_default();
        if let Some(raw) = env("FORGESSH_E2E_HARDENING") {
            let config: HardeningConfig = serde_json::from_str(&raw).unwrap();
            let conn = state.vault.lock().unwrap().get_connection_config(&server.id).unwrap();
            let steps = hardening::generate_hardening_steps(
                &config,
                hardening::HardeningContext::from_connection(&conn),
            )
            .expect("zırhlama planı üretilmeli");
            items.insert(0, hardening_item(steps, config.custom_ssh_port));
        }

        let result = execute_queue_with_state(&state, &server.id, items, |ev| {
            println!("[{}] {}: {}", ev.level, ev.item_name, ev.line)
        })
        .await;
        let port = state.vault.lock().unwrap().get_connection_config(&server.id).unwrap().port;
        println!("E2E_PORT={port}");
        println!("E2E_RESULT={:?}", result.map(|inv| (inv.cpu_usage_pct, inv.installed_software.len())));
        let _ = fs::remove_dir_all(dir);
    }

    /// Parola isteyen sudo, anlık çıktı ve zorla durdurma; sunucu bilgisi `FORGESSH_E2E_SERVER` ile verilir.
    #[tokio::test]
    #[ignore = "gerçek SSH sunucusu gerektirir"]
    async fn e2e_sudo_streaming_and_cancel() {
        use std::time::{Duration, Instant};

        let (state, dir) = temp_test_state(false);
        let input: VaultServerInput =
            serde_json::from_str(&std::env::var("FORGESSH_E2E_SERVER").unwrap()).unwrap();
        let server = state.vault.lock().unwrap().save_server(input).unwrap();
        let mut config = state.vault.lock().unwrap().get_connection_config(&server.id).unwrap();
        let mut ssh = RusshTransport::new();
        ssh.connect(&config).await.unwrap();

        let piped = ssh
            .exec("printf 'veri' | sudo tee /root/fs-test >/dev/null; sudo -n sh -c 'id -u; cat /root/fs-test; env' ; exit 7")
            .await
            .unwrap();
        assert!(piped.stdout.starts_with("0\nveri"), "{piped:?}");
        assert_eq!(piped.exit_code, 7);
        let password = config.sudo_password.clone().unwrap();
        assert!(!piped.stdout.contains(&password));
        let leftovers = ssh.exec("ls -A ~ | grep -c askpass").await.unwrap();
        assert_eq!(leftovers.stdout.trim(), "0");

        let start = Instant::now();
        let mut first_line_at = None;
        let cancel = CancelToken::default();
        let code = ssh
            .exec_streaming(
                "echo bir; sudo sleep 2; echo iki",
                &mut |_, _| {
                    first_line_at.get_or_insert(start.elapsed());
                },
                &cancel,
            )
            .await
            .unwrap();
        assert_eq!(code, 0);
        assert!(first_line_at.unwrap() < Duration::from_millis(1500));
        assert!(start.elapsed() >= Duration::from_secs(2));

        for command in [
            "sleep 4242",
            "sudo sleep 4242",
            "sudo sh -c 'sleep 4242; sleep 4242'",
            "echo x | sudo sh -c 'cat; sleep 4242'",
        ] {
            let cancel = CancelToken::default();
            let trigger = cancel.clone();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_secs(1)).await;
                trigger.request(CancelLevel::Now);
            });
            let start = Instant::now();
            let res = ssh.exec_streaming(command, &mut |_, _| {}, &cancel).await;
            assert!(matches!(res, Err(crate::ssh::transport::SshError::Cancelled)), "{command}: {res:?}");
            let left = ssh.exec("pgrep -fc '[s]leep 4242'").await.unwrap();
            println!("{command}: {:?}, kalan süreç {}", start.elapsed(), left.stdout.trim());
            assert_eq!(left.stdout.trim(), "0", "{command}");
        }

        println!("{:?}", updates::fetch_update_status(&ssh, true).await.map(|s| (s.packages.len(), s)));

        config.sudo_password = Some("yanlis".to_string());
        ssh.connect(&config).await.unwrap();
        let start = Instant::now();
        assert!(ssh.exec("sudo id").await.unwrap_err().to_string().contains("Sudo kullanılamadı"));
        assert!(ssh.exec("sudo id").await.is_err());
        println!("yanlış parola: {:?}", start.elapsed());
        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn cancel_request_stops_queue_before_next_command() {
        let (state, dir) = temp_test_state(true);
        let server = save_test_server(&state);
        let mut item = hardening_item(
            vec!["sudo systemctl bir".to_string(), "sudo systemctl iki".to_string()],
            None,
        );
        item.id = "ozel".to_string();

        let cancel = state.queue_cancel.clone();
        let mut lines = Vec::new();
        let err = execute_queue_with_state(&state, &server.id, vec![item], |ev| {
            cancel.request(CancelLevel::AfterCommand);
            lines.push(ev.line);
        })
        .await
        .expect_err("iptal edilen kuyruk hata dönmeli");
        assert_eq!(err, crate::ssh::transport::SshError::Cancelled.to_string());
        assert!(!lines.iter().any(|l| l.contains("iki")));
        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn mock_pty_session_lifecycle_works() {
        let (state, dir) = temp_test_state(true);
        let server = save_test_server(&state);
        let config = state
            .vault
            .lock()
            .unwrap()
            .get_connection_config(&server.id)
            .expect("sunucu yapılandırması bulunmalı");

        let chunks = Arc::new(Mutex::new(Vec::new()));
        let chunks_cb = Arc::clone(&chunks);
        let sid = state
            .pty_manager
            .open_session(&config, true, 80, 24, move |chunk| {
                chunks_cb.lock().unwrap().push(chunk);
            })
            .await
            .expect("mock pty açılabilmeli");

        state
            .pty_manager
            .write(&sid, "whoami\r")
            .await
            .expect("pty yazma başarılı olmalı");
        state
            .pty_manager
            .resize(&sid, 120, 40)
            .await
            .expect("pty boyutlandırma başarılı olmalı");

        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        let output = chunks.lock().unwrap().join("");
        assert!(output.contains("ubuntu"));

        state
            .pty_manager
            .close(&sid)
            .await
            .expect("pty kapatma başarılı olmalı");

        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn termux_server_guards_queue_cron_and_mock_pty() {
        let (state, dir) = temp_test_state(true);
        let termux_srv = state
            .vault
            .lock()
            .unwrap()
            .save_server(VaultServerInput {
                id: None,
                name: "poco-termux".to_string(),
                host: "192.168.1.44".to_string(),
                port: 8022,
                username: "u0_a253".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Termux,
                private_key_path: None,
                password: Some("secret".to_string()),
                sudo_password: None,
            })
            .expect("termux sunucu kaydedilebilmeli");

        assert!(is_server_termux(&state, &termux_srv.id).unwrap());
        assert!(ensure_not_termux(&state, &termux_srv.id, systemd::termux_unsupported_error()).is_err());
        assert!(ensure_not_termux(&state, &termux_srv.id, docker::termux_unsupported_error()).is_err());

        let inv = discover_with_state(&state, &termux_srv.id)
            .await
            .expect("termux keşfi başarılı olmalı");
        assert!(inv.is_termux);
        assert!(inv.ports_unavailable);

        let caddy_item = vec![QueuePlanItem {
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
        let err = execute_queue_with_state(&state, &termux_srv.id, caddy_item, |_| {})
            .await
            .expect_err("Termux üzerinde Linux reçetesi reddedilmeli");
        assert!(err.contains("Termux"));

        let mut transport = connect_transport_for_server(&state, &termux_srv.id)
            .await
            .expect("termux transport bağlanmalı");
        let cron_overview = cron::fetch_cron_overview_for_platform(transport.as_ref(), &termux_srv.id, true)
            .await
            .expect("termux cron okunabilmeli");
        assert!(cron_overview.system_jobs.is_empty());
        assert_eq!(cron_overview.user_jobs.len(), 1);
        let _ = transport.disconnect().await;

        let config = state
            .vault
            .lock()
            .unwrap()
            .get_connection_config(&termux_srv.id)
            .unwrap();
        let chunks = Arc::new(Mutex::new(Vec::new()));
        let chunks_cb = Arc::clone(&chunks);
        let sid = state
            .pty_manager
            .open_session(&config, true, 80, 24, move |chunk| {
                chunks_cb.lock().unwrap().push(chunk);
            })
            .await
            .expect("termux mock pty açılabilmeli");
        state.pty_manager.write(&sid, "pwd\r").await.unwrap();
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        let output = chunks.lock().unwrap().join("");
        assert!(output.contains("Termux"));
        assert!(output.contains("/data/data/com.termux/files/home"));
        state.pty_manager.close(&sid).await.unwrap();

        let _ = fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn web_overview_supports_native_linux_aapanel_and_termux_mock_profiles() {
        use crate::models::{WebAccessMode, WebProviderKind};

        let (state, dir) = temp_test_state(true);

        let linux_srv = save_test_server(&state);
        let aapanel_srv = state
            .vault
            .lock()
            .unwrap()
            .save_server(VaultServerInput {
                id: None,
                name: "prod-aapanel".to_string(),
                host: "aapanel.ornek.com".to_string(),
                port: 22,
                username: "root".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Linux,
                private_key_path: None,
                password: Some("pw".to_string()),
                sudo_password: None,
            })
            .unwrap();
        let termux_srv = state
            .vault
            .lock()
            .unwrap()
            .save_server(VaultServerInput {
                id: None,
                name: "poco-termux".to_string(),
                host: "192.168.1.44".to_string(),
                port: 8022,
                username: "u0_a253".to_string(),
                auth_kind: SshAuthKind::Password,
                server_type: ServerType::Termux,
                private_key_path: None,
                password: Some("pw".to_string()),
                sudo_password: None,
            })
            .unwrap();

        let native = web_get_overview_with_state(&state, &linux_srv.id)
            .await
            .expect("native linux overview başarılı olmalı");
        assert_eq!(native.provider, WebProviderKind::NativeLinux);
        assert_eq!(native.access_mode, WebAccessMode::SshNative);
        assert_eq!(native.sites.len(), 2);
        assert_eq!(native.databases.len(), 2);
        assert_eq!(native.ssl_certs.len(), 1);
        assert_eq!(native.pm2_apps.len(), 2);
        assert!(native.capabilities.can_create_site);
        assert!(native.capabilities.can_renew_ssl);

        let panel_ro = web_get_overview_with_state(&state, &aapanel_srv.id)
            .await
            .expect("aaPanel salt-okunur overview başarılı olmalı");
        assert_eq!(panel_ro.provider, WebProviderKind::Aapanel);
        assert_eq!(panel_ro.access_mode, WebAccessMode::SshReadonly);
        assert!(!panel_ro.capabilities.can_create_site);
        assert!(panel_ro.capabilities.can_read_site_config);
        assert_eq!(panel_ro.sites.len(), 2);
        assert_eq!(panel_ro.databases.len(), 1);
        assert_eq!(panel_ro.ftp_accounts.len(), 1);
        assert_eq!(panel_ro.ssl_certs.len(), 1);

        state
            .vault
            .lock()
            .unwrap()
            .save_aapanel_credentials(
                &aapanel_srv.id,
                Some("mock-secret-key".to_string()),
                Some(7800),
                Some(true),
            )
            .unwrap();
        let panel_api = web_get_overview_with_state(&state, &aapanel_srv.id)
            .await
            .expect("aaPanel API overview başarılı olmalı");
        assert_eq!(panel_api.access_mode, WebAccessMode::AapanelApi);
        assert!(panel_api.capabilities.can_create_site);
        assert!(panel_api.capabilities.can_manage_ftp);
        assert!(panel_api.aapanel.as_ref().unwrap().api_key_configured);
        assert!(panel_api.aapanel.as_ref().unwrap().tunnel_ready);

        let termux = web_get_overview_with_state(&state, &termux_srv.id)
            .await
            .expect("termux overview başarılı olmalı");
        assert_eq!(termux.provider, WebProviderKind::Termux);
        assert_eq!(termux.sites.len(), 3);
        assert_eq!(termux.databases.len(), 1);
        assert_eq!(termux.pm2_apps.len(), 1);
        assert!(!termux.capabilities.can_renew_ssl);
        assert!(!termux.capabilities.can_manage_ftp);
        assert!(termux.capabilities.can_create_site);

        let _ = fs::remove_dir_all(dir);
    }
}
