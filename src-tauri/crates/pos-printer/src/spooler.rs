use crate::detect::{parse_width_from_text, select_best_printer};
use crate::types::{AutoDetectedPrinter, NetworkProbeResult, PrinterInfo, PrinterTarget};
use std::io::{Read, Write};
use std::net::{Shutdown, SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const NETWORK_TIMEOUT: Duration = Duration::from_secs(5);
const PROBE_CONNECT_TIMEOUT: Duration = Duration::from_secs(2);
const PROBE_READ_TIMEOUT: Duration = Duration::from_millis(450);
const MIN_SEND_GAP: Duration = Duration::from_millis(350);

static SEND_LOCK: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();

pub fn list_printers() -> Result<Vec<PrinterInfo>, String> {
    platform::list_system_printers()
}

pub fn auto_detect_printer() -> Result<AutoDetectedPrinter, String> {
    let printers = list_printers()?;
    Ok(select_best_printer(printers))
}

pub fn send_raw(target: &PrinterTarget, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("Refusing to print empty payload".to_string());
    }
    let lock = SEND_LOCK.get_or_init(|| Mutex::new(None));
    let mut last_send = lock.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(prev) = *last_send {
        let elapsed = prev.elapsed();
        if elapsed < MIN_SEND_GAP {
            std::thread::sleep(MIN_SEND_GAP - elapsed);
        }
    }

    let result = match target {
        PrinterTarget::System { name } => {
            let trimmed = name.as_deref().map(str::trim).filter(|s| !s.is_empty());
            platform::send_to_system_printer(trimmed, bytes)
        }
        PrinterTarget::Network { host, port } => send_to_network_printer(host, *port, bytes),
    };
    *last_send = Some(Instant::now());
    result
}

pub fn probe_network_printer(host: &str, port: u16) -> Result<NetworkProbeResult, String> {
    let trimmed_host = host.trim();
    if trimmed_host.is_empty() {
        return Err("Network printer host/IP cannot be empty".to_string());
    }
    if port == 0 {
        return Err("Network printer port must be greater than 0".to_string());
    }

    let addrs: Vec<SocketAddr> = (trimmed_host, port)
        .to_socket_addrs()
        .map_err(|e| format!("Failed to resolve {trimmed_host}:{port}: {e}"))?
        .collect();

    if addrs.is_empty() {
        return Err(format!("No IP addresses resolved for {trimmed_host}:{port}"));
    }

    let mut stream = None;
    for addr in addrs {
        if let Ok(s) = TcpStream::connect_timeout(&addr, PROBE_CONNECT_TIMEOUT) {
            stream = Some(s);
            break;
        }
    }

    let mut stream = match stream {
        Some(s) => s,
        None => {
            return Ok(NetworkProbeResult {
                reachable: false,
                model_name: None,
                detected_paper_width_mm: None,
                detected_auto_cutter: None,
            })
        }
    };

    let _ = stream.set_read_timeout(Some(PROBE_READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(PROBE_CONNECT_TIMEOUT));

    // ESC/POS GS I 2: Printer Type ID — bit 1 (0x02) indicates auto-cutter installed
    let mut detected_auto_cutter = None;
    if stream.write_all(&[0x1D, 0x49, 0x02]).is_ok() && stream.flush().is_ok() {
        let mut buf = [0u8; 8];
        if let Ok(n) = stream.read(&mut buf) {
            if n > 0 {
                // Standard ESC/POS returns single type byte where bit 1 = auto-cutter present
                detected_auto_cutter = Some((buf[0] & 0x02) != 0);
            }
        }
    }

    // ESC/POS GS I 67 ('C'): Model Name (starts with '_' 0x5F, terminated by 0x00)
    let mut model_name = None;
    if stream.write_all(&[0x1D, 0x49, 0x43]).is_ok() && stream.flush().is_ok() {
        let mut buf = [0u8; 128];
        if let Ok(n) = stream.read(&mut buf) {
            if n > 0 {
                let raw = &buf[..n];
                let end = raw.iter().position(|&b| b == 0).unwrap_or(raw.len());
                let slice = raw[..end].strip_prefix(b"_").unwrap_or(&raw[..end]);
                let parsed: String = slice
                    .iter()
                    .copied()
                    .filter(|b| b.is_ascii() && !b.is_ascii_control())
                    .map(char::from)
                    .collect::<String>()
                    .trim()
                    .to_string();
                if !parsed.is_empty() {
                    model_name = Some(parsed);
                }
            }
        }
    }

    let detected_paper_width_mm = model_name.as_deref().and_then(parse_width_from_text);

    Ok(NetworkProbeResult {
        reachable: true,
        model_name,
        detected_paper_width_mm,
        detected_auto_cutter,
    })
}

pub fn send_to_network_printer(host: &str, port: u16, bytes: &[u8]) -> Result<(), String> {
    let trimmed_host = host.trim();
    if trimmed_host.is_empty() {
        return Err("Network printer host/IP cannot be empty".to_string());
    }
    if port == 0 {
        return Err("Network printer port must be greater than 0".to_string());
    }

    let addrs: Vec<SocketAddr> = (trimmed_host, port)
        .to_socket_addrs()
        .map_err(|e| format!("Failed to resolve {trimmed_host}:{port}: {e}"))?
        .collect();

    if addrs.is_empty() {
        return Err(format!("No IP addresses resolved for {trimmed_host}:{port}"));
    }

    let mut last_err = None;
    for addr in addrs {
        match TcpStream::connect_timeout(&addr, NETWORK_TIMEOUT) {
            Ok(mut stream) => {
                stream
                    .set_write_timeout(Some(NETWORK_TIMEOUT))
                    .map_err(|e| format!("Failed to configure socket timeout: {e}"))?;
                stream
                    .write_all(bytes)
                    .map_err(|e| format!("Failed writing to {trimmed_host}:{port}: {e}"))?;
                stream
                    .flush()
                    .map_err(|e| format!("Failed flushing socket to {trimmed_host}:{port}: {e}"))?;
                // Half-close write side and briefly drain so single-socket LAN printers
                // finish receiving before TCP teardown instead of wedging port 9100.
                let _ = stream.shutdown(Shutdown::Write);
                let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
                let mut drain = [0u8; 64];
                while let Ok(n) = stream.read(&mut drain) {
                    if n == 0 {
                        break;
                    }
                }
                return Ok(());
            }
            Err(e) => {
                last_err = Some(e);
            }
        }
    }

    Err(format!(
        "Could not connect to printer at {trimmed_host}:{port}: {}",
        last_err
            .map(|e| e.to_string())
            .unwrap_or_else(|| "unknown error".to_string())
    ))
}

pub fn parse_cups_lpoptions(output: &str) -> (Option<String>, Option<u16>, Option<bool>) {
    let mut form_name = None;
    let mut width_mm = None;
    let mut auto_cutter = None;

    for line in output.lines() {
        let Some((key_part, vals_part)) = line.split_once(':') else {
            continue;
        };
        let key_lower = key_part.trim().to_lowercase();
        let vals = vals_part.trim();

        let active_val = vals
            .split_whitespace()
            .find(|tok| tok.starts_with('*'))
            .map(|tok| tok.trim_start_matches('*').to_string());

        if key_lower.starts_with("pagesize") || key_lower.starts_with("mediasize") {
            if let Some(ref active) = active_val {
                form_name = Some(active.clone());
                width_mm = parse_width_from_text(active);
            }
            if width_mm.is_none() {
                width_mm = parse_width_from_text(vals);
            }
        }

        if key_lower.contains("cut") {
            if let Some(ref active) = active_val {
                let al = active.to_lowercase();
                if al == "none" || al == "nocut" || al == "off" || al == "false" {
                    auto_cutter = Some(false);
                } else {
                    auto_cutter = Some(true);
                }
            } else {
                auto_cutter = Some(true);
            }
        }
    }

    (form_name, width_mm, auto_cutter)
}

#[cfg(not(target_os = "windows"))]
mod platform {
    use super::parse_cups_lpoptions;
    use crate::detect::infer_thermal_profile;
    use crate::types::PrinterInfo;
    use std::collections::HashMap;
    use std::io::Write;
    use std::process::{Command, Stdio};

    fn get_default_printer_name() -> Option<String> {
        let out = Command::new("lpstat").arg("-d").output().ok()?;
        if !out.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&out.stdout);
        stdout
            .lines()
            .find_map(|line| line.split(':').nth(1))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    }

    fn get_device_uris() -> HashMap<String, String> {
        let mut map = HashMap::new();
        let Ok(out) = Command::new("lpstat").arg("-v").output() else {
            return map;
        };
        if !out.status.success() {
            return map;
        }
        let stdout = String::from_utf8_lossy(&out.stdout);
        // Example: "device for XP-80C: usb://Xprinter/XP-80C?serial=..."
        for line in stdout.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("device for ") {
                if let Some((name, uri)) = rest.split_once(':') {
                    let n = name.trim();
                    let u = uri.trim();
                    if !n.is_empty() && !u.is_empty() {
                        map.insert(n.to_string(), u.to_string());
                    }
                }
            }
        }
        map
    }

    fn read_ppd_nickname(printer_name: &str) -> Option<String> {
        if printer_name.contains('/') || printer_name.contains("..") {
            return None;
        }
        let path = format!("/etc/cups/ppd/{printer_name}.ppd");
        let content = std::fs::read_to_string(path).ok()?;
        for line in content.lines().take(80) {
            if let Some(rest) = line.strip_prefix("*NickName:") {
                let cleaned = rest.trim().trim_matches('"').trim();
                if !cleaned.is_empty() {
                    return Some(cleaned.to_string());
                }
            }
        }
        None
    }

    pub fn list_system_printers() -> Result<Vec<PrinterInfo>, String> {
        let default_name = get_default_printer_name();
        let device_uris = get_device_uris();

        let out = match Command::new("lpstat").arg("-p").output() {
            Ok(o) => o,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(format!("Failed to invoke lpstat: {e}")),
        };

        if !out.status.success() {
            return Ok(Vec::new());
        }

        let stdout = String::from_utf8_lossy(&out.stdout);
        let mut printers = Vec::new();
        for line in stdout.lines() {
            let trimmed = line.trim();
            if !trimmed.starts_with("printer ") {
                continue;
            }
            let rest = &trimmed["printer ".len()..];
            if let Some(name) = rest.split_whitespace().next() {
                let status = rest[name.len()..].trim().trim_end_matches('.').to_string();
                let port = device_uris.get(name).cloned();
                let driver = read_ppd_nickname(name);

                let (form_name, media_width_mm, hardware_auto_cutter) = Command::new("lpoptions")
                    .args(["-p", name, "-l"])
                    .output()
                    .ok()
                    .filter(|o| o.status.success())
                    .map(|o| parse_cups_lpoptions(&String::from_utf8_lossy(&o.stdout)))
                    .unwrap_or((None, None, None));

                let (is_thermal, thermal_score, detected_paper_width_mm, detected_auto_cutter) =
                    infer_thermal_profile(
                        name,
                        driver.as_deref(),
                        port.as_deref(),
                        form_name.as_deref(),
                        media_width_mm,
                        hardware_auto_cutter,
                    );

                printers.push(PrinterInfo {
                    name: name.to_string(),
                    is_default: default_name.as_deref() == Some(name),
                    status: if status.is_empty() { None } else { Some(status) },
                    driver,
                    port,
                    is_thermal,
                    thermal_score,
                    detected_paper_width_mm,
                    detected_auto_cutter,
                });
            }
        }
        Ok(printers)
    }

    pub fn send_to_system_printer(printer_name: Option<&str>, bytes: &[u8]) -> Result<(), String> {
        let mut cmd = Command::new("lp");
        if let Some(name) = printer_name {
            cmd.arg("-d").arg(name);
        }
        cmd.arg("-o").arg("raw");
        cmd.arg("-o").arg("job-sheets=none");
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "CUPS `lp` command not found. Please install CUPS (`cups` / `cups-client`) or configure a LAN TCP :9100 printer.".to_string()
            } else {
                format!("Failed to start `lp`: {e}")
            }
        })?;

        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(bytes)
                .map_err(|e| format!("Failed writing receipt bytes to `lp`: {e}"))?;
        }

        let out = child
            .wait_with_output()
            .map_err(|e| format!("Failed waiting for `lp`: {e}"))?;

        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                format!("`lp` exited with status {}", out.status)
            } else {
                format!("CUPS print failed: {stderr}")
            });
        }

        Ok(())
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use crate::detect::infer_thermal_profile;
    use crate::types::PrinterInfo;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, EnumPrintersW, GetDefaultPrinterW,
        OpenPrinterW, StartDocPrinterW, StartPagePrinter, WritePrinter, DOC_INFO_1W,
        PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_INFO_2W,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    unsafe fn from_pwstr(ptr: *const u16) -> String {
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while *ptr.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
    }

    fn from_wide_slice(slice: &[u16]) -> Option<String> {
        let end = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        let s = String::from_utf16_lossy(&slice[..end]).trim().to_string();
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }

    fn get_default_printer_name() -> Option<String> {
        let mut len: u32 = 0;
        unsafe {
            GetDefaultPrinterW(null_mut(), &mut len);
        }
        if len == 0 {
            return None;
        }
        let mut buf = vec![0u16; len as usize];
        let ok = unsafe { GetDefaultPrinterW(buf.as_mut_ptr(), &mut len) };
        if ok == 0 {
            return None;
        }
        let trimmed = buf.split(|&c| c == 0).next().unwrap_or(&[]);
        let s = String::from_utf16_lossy(trimmed);
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }

    pub fn list_system_printers() -> Result<Vec<PrinterInfo>, String> {
        let default_name = get_default_printer_name();
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let mut needed: u32 = 0;
        let mut returned: u32 = 0;

        unsafe {
            EnumPrintersW(flags, null(), 2, null_mut(), 0, &mut needed, &mut returned);
        }
        if needed == 0 {
            return Ok(Vec::new());
        }

        let mut buffer = vec![0u8; needed as usize];
        let ok = unsafe {
            EnumPrintersW(
                flags,
                null(),
                2,
                buffer.as_mut_ptr(),
                needed,
                &mut needed,
                &mut returned,
            )
        };
        if ok == 0 {
            return Err("Failed to enumerate Windows printers".to_string());
        }

        let infos = unsafe {
            std::slice::from_raw_parts(buffer.as_ptr() as *const PRINTER_INFO_2W, returned as usize)
        };

        let mut printers = Vec::with_capacity(infos.len());
        for info in infos {
            let name = unsafe { from_pwstr(info.pPrinterName) };
            if name.is_empty() {
                continue;
            }
            let driver_str = unsafe { from_pwstr(info.pDriverName) };
            let port_str = unsafe { from_pwstr(info.pPortName) };
            let driver = if driver_str.is_empty() { None } else { Some(driver_str) };
            let port = if port_str.is_empty() { None } else { Some(port_str) };

            let (form_name, media_width_mm) = if !info.pDevMode.is_null() {
                let dm = unsafe { &*info.pDevMode };
                let raw_w = unsafe { dm.Anonymous1.Anonymous1.dmPaperWidth };
                let mm = if raw_w > 0 { Some((raw_w as u16) / 10) } else { None };
                let form = from_wide_slice(&dm.dmFormName);
                (form, mm)
            } else {
                (None, None)
            };

            let status = if info.Status == 0 {
                Some("Ready".to_string())
            } else {
                Some(format!("Status 0x{:X}", info.Status))
            };

            let (is_thermal, thermal_score, detected_paper_width_mm, detected_auto_cutter) =
                infer_thermal_profile(
                    &name,
                    driver.as_deref(),
                    port.as_deref(),
                    form_name.as_deref(),
                    media_width_mm,
                    None,
                );

            printers.push(PrinterInfo {
                is_default: default_name.as_deref() == Some(name.as_str()),
                name,
                status,
                driver,
                port,
                is_thermal,
                thermal_score,
                detected_paper_width_mm,
                detected_auto_cutter,
            });
        }
        Ok(printers)
    }

    struct PrinterGuard(HANDLE);
    impl Drop for PrinterGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    ClosePrinter(self.0);
                }
            }
        }
    }

    pub fn send_to_system_printer(printer_name: Option<&str>, bytes: &[u8]) -> Result<(), String> {
        let target_name = match printer_name {
            Some(n) => n.to_string(),
            None => get_default_printer_name()
                .ok_or_else(|| "No default Windows printer is configured".to_string())?,
        };

        let wide_name = to_wide(&target_name);
        let mut handle: HANDLE = null_mut();
        let opened = unsafe { OpenPrinterW(wide_name.as_ptr(), &mut handle, null()) };
        if opened == 0 || handle.is_null() {
            return Err(format!("Failed to open Windows printer '{target_name}'"));
        }
        let _guard = PrinterGuard(handle);

        let mut doc_name = to_wide("NEVERBE POS Receipt");
        let mut datatype = to_wide("RAW");
        let doc_info = DOC_INFO_1W {
            pDocName: doc_name.as_mut_ptr(),
            pOutputFile: null_mut(),
            pDatatype: datatype.as_mut_ptr(),
        };

        let job_id = unsafe { StartDocPrinterW(handle, 1, &doc_info as *const DOC_INFO_1W) };
        if job_id == 0 {
            return Err(format!("StartDocPrinterW failed for '{target_name}'"));
        }

        struct DocGuard(HANDLE);
        impl Drop for DocGuard {
            fn drop(&mut self) {
                unsafe {
                    EndDocPrinter(self.0);
                }
            }
        }
        let _doc_guard = DocGuard(handle);

        if unsafe { StartPagePrinter(handle) } == 0 {
            return Err(format!("StartPagePrinter failed for '{target_name}'"));
        }

        let mut written: u32 = 0;
        let wrote = unsafe {
            WritePrinter(
                handle,
                bytes.as_ptr() as *const _,
                bytes.len() as u32,
                &mut written,
            )
        };
        unsafe {
            EndPagePrinter(handle);
        }

        if wrote == 0 || written as usize != bytes.len() {
            return Err(format!(
                "WritePrinter wrote {written}/{} bytes to '{target_name}'",
                bytes.len()
            ));
        }

        Ok(())
    }
}
