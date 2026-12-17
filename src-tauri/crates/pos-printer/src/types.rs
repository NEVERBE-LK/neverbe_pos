use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
    pub name: String,
    pub is_default: bool,
    pub status: Option<String>,
    pub driver: Option<String>,
    pub port: Option<String>,
    pub is_thermal: bool,
    pub thermal_score: u8,
    pub detected_paper_width_mm: Option<u16>,
    pub detected_auto_cutter: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AutoDetectedPrinter {
    pub printer: Option<PrinterInfo>,
    pub printers: Vec<PrinterInfo>,
    pub paper_width_mm: u16,
    pub auto_cut: bool,
    pub detection_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NetworkProbeResult {
    pub reachable: bool,
    pub model_name: Option<String>,
    pub detected_paper_width_mm: Option<u16>,
    pub detected_auto_cutter: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PrinterTarget {
    System { name: Option<String> },
    Network { host: String, port: u16 },
}

impl Default for PrinterTarget {
    fn default() -> Self {
        Self::System { name: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterConfig {
    #[serde(default)]
    pub target: PrinterTarget,
    #[serde(default = "default_paper_width_mm")]
    pub paper_width_mm: u16,
    #[serde(default = "default_copies")]
    pub copies: u8,
    #[serde(default = "default_true")]
    pub auto_cut: bool,
    #[serde(default)]
    pub open_cash_drawer: bool,
    #[serde(default = "default_true")]
    pub print_logo: bool,
}

fn default_paper_width_mm() -> u16 {
    58
}

fn default_copies() -> u8 {
    1
}

fn default_true() -> bool {
    true
}

impl Default for PrinterConfig {
    fn default() -> Self {
        Self {
            target: PrinterTarget::default(),
            paper_width_mm: 58,
            copies: 1,
            auto_cut: true,
            open_cash_drawer: false,
            print_logo: true,
        }
    }
}

impl PrinterConfig {
    pub fn column_width(&self) -> usize {
        let w = self.paper_width_mm;
        if w >= 100 {
            64
        } else if w >= 72 {
            48
        } else if w >= 52 {
            32
        } else {
            ((w.saturating_sub(8) as usize * 6) / 10).clamp(24, 64)
        }
    }

    pub fn logo_max_width_px(&self) -> u32 {
        let w = self.paper_width_mm as u32;
        if w >= 100 {
            448
        } else if w >= 72 {
            320
        } else if w >= 52 {
            240
        } else {
            (w.saturating_sub(8) * 4).clamp(160, 448)
        }
    }

    pub fn effective_copies(&self) -> u8 {
        self.copies.clamp(1, 5)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceReceiptItem {
    pub name: String,
    #[serde(default)]
    pub variant_name: Option<String>,
    pub size: Option<String>,
    pub quantity: f64,
    pub price: f64,
    #[serde(default)]
    pub discount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceReceiptData {
    pub order_id: String,
    pub created_at_formatted: String,
    pub items: Vec<InvoiceReceiptItem>,
    pub subtotal: f64,
    #[serde(default)]
    pub item_discount_total: f64,
    #[serde(default)]
    pub promotion_discount: f64,
    #[serde(default)]
    pub fee: f64,
    #[serde(default)]
    pub is_fee_prepaid: bool,
    #[serde(default)]
    pub prepaid_shipping: f64,
    pub total: f64,
    #[serde(default)]
    pub cod_balance: f64,
    pub payment_method: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeItemLine {
    pub name: String,
    pub size: Option<String>,
    pub quantity: f64,
    pub price: f64,
    #[serde(default)]
    pub discount: f64,
    pub condition: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeReceiptData {
    pub exchange_id: String,
    pub original_order_id: String,
    pub credit_note_id: Option<String>,
    pub created_at_formatted: String,
    #[serde(default)]
    pub returned_items: Vec<ExchangeItemLine>,
    #[serde(default)]
    pub replacement_items: Vec<ExchangeItemLine>,
    #[serde(default)]
    pub return_total: f64,
    #[serde(default)]
    pub replacement_total: f64,
    #[serde(default)]
    pub price_difference: f64,
    pub refund_method: Option<String>,
}
