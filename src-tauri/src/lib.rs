use pos_printer::{
    ExchangeReceiptData, InvoiceReceiptData, PrinterConfig, PrinterInfo,
};
use tauri::Manager;

const LOGO_PNG: &[u8] = include_bytes!("../../public/logo.png");

#[tauri::command]
async fn list_printers() -> Result<Vec<PrinterInfo>, String> {
    tauri::async_runtime::spawn_blocking(pos_printer::spooler::list_printers)
        .await
        .map_err(|e| format!("Printer discovery task failed: {e}"))?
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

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
        .invoke_handler(tauri::generate_handler![
            list_printers,
            print_invoice_receipt,
            print_exchange_receipt,
            print_test_receipt,
            open_cash_drawer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEVERBE POS desktop application");
}
