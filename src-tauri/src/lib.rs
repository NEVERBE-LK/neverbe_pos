use pos_printer::{
    AutoDetectedPrinter, ExchangeReceiptData, InvoiceReceiptData, NetworkProbeResult,
    PrinterConfig, PrinterInfo,
};
use serde::{Deserialize, Serialize};
use std::collections::hash_map::RandomState;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

const LOGO_PNG: &[u8] = include_bytes!("../../public/logo.png");

#[tauri::command]
async fn list_printers() -> Result<Vec<PrinterInfo>, String> {
    tauri::async_runtime::spawn_blocking(pos_printer::spooler::list_printers)
        .await
        .map_err(|e| format!("Printer discovery task failed: {e}"))?
}

#[tauri::command]
async fn auto_detect_printer() -> Result<AutoDetectedPrinter, String> {
    tauri::async_runtime::spawn_blocking(pos_printer::auto_detect_printer)
        .await
        .map_err(|e| format!("Printer auto-detection task failed: {e}"))?
}

#[tauri::command]
async fn probe_network_printer(host: String, port: u16) -> Result<NetworkProbeResult, String> {
    tauri::async_runtime::spawn_blocking(move || pos_printer::probe_network_printer(&host, port))
        .await
        .map_err(|e| format!("Network printer probe task failed: {e}"))?
}

#[tauri::command]
async fn print_invoice_receipt(
    config: PrinterConfig,
    receipt: InvoiceReceiptData,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        pos_printer::print_invoice(&config, &receipt, Some(LOGO_PNG))
    })
    .await
    .map_err(|e| format!("Print task failed: {e}"))?
}

#[tauri::command]
async fn print_exchange_receipt(
    config: PrinterConfig,
    receipt: ExchangeReceiptData,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        pos_printer::print_exchange(&config, &receipt, Some(LOGO_PNG))
    })
    .await
    .map_err(|e| format!("Exchange print task failed: {e}"))?
}

#[tauri::command]
async fn print_test_receipt(config: PrinterConfig) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || pos_printer::print_test(&config, Some(LOGO_PNG)))
        .await
        .map_err(|e| format!("Test print task failed: {e}"))?
}

#[tauri::command]
async fn open_cash_drawer(config: PrinterConfig) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || pos_printer::kick_cash_drawer(&config.target))
        .await
        .map_err(|e| format!("Cash drawer task failed: {e}"))?
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedDesktopCredential {
    email: String,
    password: String,
    label: Option<String>,
    updated_at: u64,
}

fn credentials_paths(app: &tauri::AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Failed to locate app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok((dir.join(".cred_key"), dir.join("saved_credentials.dat")))
}

fn write_restricted(path: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    fs::write(path, bytes).map_err(|e| format!("Failed to write file: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

fn load_or_create_key(key_path: &PathBuf) -> Result<Vec<u8>, String> {
    if let Ok(existing) = fs::read(key_path) {
        if existing.len() >= 32 {
            return Ok(existing);
        }
    }
    let mut key = Vec::with_capacity(64);
    for i in 0..8u64 {
        let mut h = RandomState::new().build_hasher();
        h.write_u64(i);
        let now_nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0);
        h.write_u64(now_nanos);
        key.extend_from_slice(&h.finish().to_le_bytes());
    }
    write_restricted(key_path, &key)?;
    Ok(key)
}

fn xor_with_key(data: &[u8], key: &[u8]) -> Vec<u8> {
    if key.is_empty() {
        return data.to_vec();
    }
    data.iter()
        .enumerate()
        .map(|(idx, byte)| byte ^ key[idx % key.len()])
        .collect()
}

fn read_credentials_sync(app: &tauri::AppHandle) -> Result<Vec<SavedDesktopCredential>, String> {
    let (key_path, data_path) = credentials_paths(app)?;
    if !data_path.exists() {
        return Ok(Vec::new());
    }
    let key = load_or_create_key(&key_path)?;
    let encrypted = fs::read(&data_path).map_err(|e| format!("Failed to read credentials: {e}"))?;
    if encrypted.is_empty() {
        return Ok(Vec::new());
    }
    let plain = xor_with_key(&encrypted, &key);
    match serde_json::from_slice::<Vec<SavedDesktopCredential>>(&plain) {
        Ok(list) => Ok(list),
        Err(_) => Ok(Vec::new()),
    }
}

fn write_credentials_sync(
    app: &tauri::AppHandle,
    list: &[SavedDesktopCredential],
) -> Result<(), String> {
    let (key_path, data_path) = credentials_paths(app)?;
    let key = load_or_create_key(&key_path)?;
    let json =
        serde_json::to_vec(list).map_err(|e| format!("Failed to encode credentials: {e}"))?;
    let encrypted = xor_with_key(&json, &key);
    write_restricted(&data_path, &encrypted)
}

#[tauri::command]
async fn list_desktop_credentials(
    app: tauri::AppHandle,
) -> Result<Vec<SavedDesktopCredential>, String> {
    tauri::async_runtime::spawn_blocking(move || read_credentials_sync(&app))
        .await
        .map_err(|e| format!("Credential read task failed: {e}"))?
}

#[tauri::command]
async fn save_desktop_credential(
    app: tauri::AppHandle,
    email: String,
    password: String,
    label: Option<String>,
) -> Result<(), String> {
    let normalized = email.trim().to_lowercase();
    if normalized.is_empty() || password.is_empty() {
        return Ok(());
    }
    let display_email = email.trim().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let mut list = read_credentials_sync(&app)?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        list.retain(|entry| entry.email.trim().to_lowercase() != normalized);
        list.insert(
            0,
            SavedDesktopCredential {
                email: display_email,
                password,
                label: label.filter(|s| !s.trim().is_empty()),
                updated_at: now,
            },
        );
        list.truncate(10);
        write_credentials_sync(&app, &list)
    })
    .await
    .map_err(|e| format!("Credential save task failed: {e}"))?
}

#[tauri::command]
async fn delete_desktop_credential(app: tauri::AppHandle, email: String) -> Result<(), String> {
    let normalized = email.trim().to_lowercase();
    tauri::async_runtime::spawn_blocking(move || {
        let mut list = read_credentials_sync(&app)?;
        list.retain(|entry| entry.email.trim().to_lowercase() != normalized);
        write_credentials_sync(&app, &list)
    })
    .await
    .map_err(|e| format!("Credential delete task failed: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_notification::init());

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                    let _ = window.set_icon(icon);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_printers,
            auto_detect_printer,
            probe_network_printer,
            print_invoice_receipt,
            print_exchange_receipt,
            print_test_receipt,
            open_cash_drawer,
            list_desktop_credentials,
            save_desktop_credential,
            delete_desktop_credential,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEVERBE POS desktop application");
}
