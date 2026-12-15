use crate::types::{AutoDetectedPrinter, PrinterInfo};
use std::cmp::Ordering;

pub fn normalize_paper_width_mm(raw_mm: u16) -> Option<u16> {
    if raw_mm == 0 || raw_mm > 120 {
        return None;
    }
    if (44..=62).contains(&raw_mm) {
        Some(58)
    } else if (68..=86).contains(&raw_mm) {
        Some(80)
    } else if (100..=118).contains(&raw_mm) {
        Some(112)
    } else if raw_mm >= 40 {
        Some(raw_mm)
    } else {
        None
    }
}

pub fn parse_width_from_text(text: &str) -> Option<u16> {
    let lower = text.to_lowercase();

    if let Some(pts_mm) = parse_cups_wh_points_mm(&lower) {
        return normalize_paper_width_mm(pts_mm);
    }

    for token in [
        "112mm", "110mm", "112x", "x112", "112 ", " 112",
    ] {
        if lower.contains(token) {
            return Some(112);
        }
    }

    for token in [
        "80mm", "80 mm", "72mm", "76mm", "80x", "x80", "roll80", "xp-80", "xp80",
        "pos-80", "pos80", "gp-80", "gp80", "rp80", "rp326", "tm-t82", "tm-t88",
        "tm-t20", "tm-m30", "tsp100", "tsp143", "tsp650", "srp-350", "srp350",
        "ct-s310", "ct-s801", "80c", "80l", "80h",
    ] {
        if lower.contains(token) {
            return Some(80);
        }
    }

    for token in [
        "58mm", "58 mm", "48mm", "58x", "x58", "roll58", "xp-58", "xp58",
        "pos-58", "pos58", "gp-58", "gp58", "rp58", "tm-t20-58", "58ii", "58h",
    ] {
        if lower.contains(token) {
            return Some(58);
        }
    }

    // Bare number boundaries like "POS 80" or "XPrinter 58"
    for word in lower.split(|c: char| !c.is_ascii_alphanumeric()) {
        match word {
            "112" | "110" => return Some(112),
            "80" | "72" | "76" => return Some(80),
            "58" | "48" => return Some(58),
            _ => {}
        }
    }

    None
}

fn parse_cups_wh_points_mm(lower: &str) -> Option<u16> {
    // Matches CUPS custom token like "w226h842" or "custom.226x842"
    for part in lower.split(|c: char| c.is_whitespace() || c == '/') {
        let cleaned = part.trim_start_matches('*');
        if let Some(rest) = cleaned.strip_prefix('w') {
            if let Some(h_idx) = rest.find('h') {
                if let Ok(pts) = rest[..h_idx].parse::<f64>() {
                    if pts > 80.0 && pts < 400.0 {
                        let mm = (pts * 25.4 / 72.0).round() as u16;
                        return Some(mm);
                    }
                }
            }
        }
    }
    None
}

pub fn infer_thermal_profile(
    name: &str,
    driver: Option<&str>,
    port: Option<&str>,
    form_name: Option<&str>,
    media_width_mm: Option<u16>,
    hardware_auto_cutter: Option<bool>,
) -> (bool, u8, Option<u16>, Option<bool>) {
    let combined = format!(
        "{} {} {} {}",
        name,
        driver.unwrap_or(""),
        port.unwrap_or(""),
        form_name.unwrap_or("")
    )
    .to_lowercase();

    let mut score: i32 = 0;

    const THERMAL_KEYWORDS: &[(&str, i32)] = &[
        ("xprinter", 50),
        ("xp-", 45),
        ("xp58", 45),
        ("xp80", 45),
        ("pos-58", 50),
        ("pos-80", 50),
        ("pos58", 45),
        ("pos80", 45),
        ("epson tm", 50),
        ("tm-t", 45),
        ("tm-m", 45),
        ("tm-u", 40),
        ("star tsp", 50),
        ("tsp100", 45),
        ("tsp143", 45),
        ("tsp650", 45),
        ("bixolon", 50),
        ("srp-", 45),
        ("rongta", 50),
        ("rp58", 45),
        ("rp80", 45),
        ("rp326", 45),
        ("gprinter", 50),
        ("gp-58", 45),
        ("gp-80", 45),
        ("munbyn", 45),
        ("zywell", 45),
        ("hprt", 45),
        ("sewoo", 45),
        ("citizen ct", 45),
        ("thermal", 40),
        ("receipt", 40),
        ("esc/pos", 40),
        ("escpos", 40),
        ("58mm", 30),
        ("80mm", 30),
        ("112mm", 30),
        ("generic / text only", 20),
        ("raw queue", 20),
    ];

    for (kw, pts) in THERMAL_KEYWORDS {
        if combined.contains(kw) {
            score += pts;
        }
    }

    if let Some(p) = port {
        let pl = p.to_lowercase();
        if pl.starts_with("usb") || pl.contains("esdprt") || pl.starts_with("socket://") {
            score += 15;
        }
    }

    let normalized_media = media_width_mm.and_then(normalize_paper_width_mm);
    let parsed_form = form_name.and_then(parse_width_from_text);
    let parsed_name = parse_width_from_text(&format!("{} {}", name, driver.unwrap_or("")));
    let detected_width = normalized_media.or(parsed_form).or(parsed_name);

    if detected_width.is_some() {
        score += 25;
    }

    // Penalize virtual PDF/XPS/Office printers so they never rank above a real receipt printer
    const NON_THERMAL_KEYWORDS: &[&str] = &[
        "microsoft print to pdf",
        "microsoft xps",
        "onenote",
        "fax",
        "cups-pdf",
        "save as pdf",
        "laserjet",
        "deskjet",
        "officejet",
        "ecotank",
        "pixma",
        "imageclass",
        "brother hl",
        "xerox",
    ];
    for kw in NON_THERMAL_KEYWORDS {
        if combined.contains(kw) {
            score -= 80;
        }
    }
    if let Some(raw_w) = media_width_mm {
        if raw_w >= 180 {
            score -= 30;
        }
    }

    let clamped_score = score.clamp(0, 100) as u8;
    let is_thermal = clamped_score >= 30;

    let detected_cutter = if let Some(hw) = hardware_auto_cutter {
        Some(hw)
    } else if !is_thermal {
        None
    } else if combined.contains("autocut")
        || combined.contains("auto-cut")
        || combined.contains("cutter")
        || combined.contains("xp-80")
        || combined.contains("xp80")
        || combined.contains("xp-c")
        || combined.contains("xp-q")
        || combined.contains("xp-n160")
        || combined.contains("tm-t")
        || combined.contains("tm-m")
        || combined.contains("tsp143")
        || combined.contains("tsp650")
        || combined.contains("srp-350")
        || combined.contains("rp80")
        || combined.contains("rp326")
        || combined.contains("gp-80")
        || detected_width.map(|w| w >= 72).unwrap_or(false)
    {
        Some(true)
    } else if combined.contains("xp-58")
        || combined.contains("xp58")
        || combined.contains("pos-58")
        || combined.contains("pos58")
        || combined.contains("gp-58")
        || combined.contains("gp58")
        || combined.contains("rp58")
    {
        Some(false)
    } else {
        None
    };

    (is_thermal, clamped_score, detected_width, detected_cutter)
}

pub fn select_best_printer(mut printers: Vec<PrinterInfo>) -> AutoDetectedPrinter {
    printers.sort_by(|a, b| {
        b.is_thermal
            .cmp(&a.is_thermal)
            .then_with(|| b.thermal_score.cmp(&a.thermal_score))
            .then_with(|| b.is_default.cmp(&a.is_default))
            .then_with(|| a.name.cmp(&b.name))
            .then_with(|| Ordering::Equal)
    });

    let chosen = printers
        .iter()
        .find(|p| p.is_thermal)
        .or_else(|| printers.iter().find(|p| p.is_default))
        .or_else(|| printers.first())
        .cloned();

    let (paper_width_mm, auto_cut, detection_source) = match &chosen {
        Some(p) => {
            let width = p.detected_paper_width_mm.unwrap_or(58);
            let cut = p.detected_auto_cutter.unwrap_or(width >= 72);
            let src = if p.is_thermal {
                format!("Auto-detected thermal printer ({})", p.name)
            } else {
                format!("OS default / fallback printer ({})", p.name)
            };
            (width, cut, src)
        }
        None => (58, true, "No OS printers found (defaults applied)".to_string()),
    };

    AutoDetectedPrinter {
        printer: chosen,
        printers,
        paper_width_mm,
        auto_cut,
        detection_source,
    }
}
