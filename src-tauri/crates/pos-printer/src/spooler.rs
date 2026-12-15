use crate::types::{PrinterInfo, PrinterTarget};
use std::io::Write;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::time::Duration;

const NETWORK_TIMEOUT: Duration = Duration::from_secs(5);

pub fn list_printers() -> Result<Vec<PrinterInfo>, String> {
    platform::list_system_printers()
}

pub fn send_raw(target: &PrinterTarget, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("Refusing to print empty payload".to_string());
    }
    match target {
        PrinterTarget::System { name } => {
            let trimmed = name.as_deref().map(str::trim).filter(|s| !s.is_empty());
            platform::send_to_system_printer(trimmed, bytes)
        }
        PrinterTarget::Network { host, port } => send_to_network_printer(host, *port, bytes),
    }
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

#[cfg(not(target_os = "windows"))]
mod platform {
    use crate::types::PrinterInfo;
    use std::io::Write;
    use std::process::{Command, Stdio};

    fn get_default_printer_name() -> Option<String> {
        let out = Command::new("lpstat").arg("-d").output().ok()?;
        if !out.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&out.stdout);
        // Example: "system default destination: XP-58"
        stdout
            .lines()
            .find_map(|line| line.split(':').nth(1))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    }

    pub fn list_system_printers() -> Result<Vec<PrinterInfo>, String> {
        let default_name = get_default_printer_name();

        let out = match Command::new("lpstat").arg("-p").output() {
            Ok(o) => o,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(format!("Failed to invoke lpstat: {e}")),
        };

        if !out.status.success() {
            // CUPS returns exit code 1 when no destinations are added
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
                printers.push(PrinterInfo {
                    name: name.to_string(),
                    is_default: default_name.as_deref() == Some(name),
                    status: if status.is_empty() { None } else { Some(status) },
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
    use crate::types::PrinterInfo;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, EnumPrintersW, GetDefaultPrinterW,
        OpenPrinterW, StartDocPrinterW, StartPagePrinter, WritePrinter, DOC_INFO_1W,
        PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_INFO_4W,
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
            EnumPrintersW(flags, null(), 4, null_mut(), 0, &mut needed, &mut returned);
        }
        if needed == 0 {
            return Ok(Vec::new());
        }

        let mut buffer = vec![0u8; needed as usize];
        let ok = unsafe {
            EnumPrintersW(
                flags,
                null(),
                4,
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
            std::slice::from_raw_parts(buffer.as_ptr() as *const PRINTER_INFO_4W, returned as usize)
        };

        let mut printers = Vec::with_capacity(infos.len());
        for info in infos {
            let name = unsafe { from_pwstr(info.pPrinterName) };
            if name.is_empty() {
                continue;
            }
            printers.push(PrinterInfo {
                is_default: default_name.as_deref() == Some(name.as_str()),
                name,
                status: None,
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
