use crate::types::{ExchangeReceiptData, InvoiceReceiptData, PrinterConfig};
use image::imageops::{crop_imm, FilterType};
use image::{DynamicImage, GrayImage, Luma};

pub struct EscPosBuilder {
    buf: Vec<u8>,
}

impl EscPosBuilder {
    pub fn new() -> Self {
        Self { buf: Vec::with_capacity(2048) }
    }

    pub fn init(&mut self) -> &mut Self {
        // ESC @ (reset), FS . (cancel Chinese/Kanji character mode), ESC t 0 (PC437)
        self.buf
            .extend_from_slice(&[0x1B, 0x40, 0x1C, 0x2E, 0x1B, 0x74, 0x00]);
        self
    }

    pub fn align_left(&mut self) -> &mut Self {
        self.buf.extend_from_slice(&[0x1B, 0x61, 0]);
        self
    }

    pub fn align_center(&mut self) -> &mut Self {
        self.buf.extend_from_slice(&[0x1B, 0x61, 1]);
        self
    }

    pub fn align_right(&mut self) -> &mut Self {
        self.buf.extend_from_slice(&[0x1B, 0x61, 2]);
        self
    }

    pub fn bold(&mut self, on: bool) -> &mut Self {
        self.buf.extend_from_slice(&[0x1B, 0x45, if on { 1 } else { 0 }]);
        self
    }

    pub fn double_size(&mut self, on: bool) -> &mut Self {
        self.buf.extend_from_slice(&[0x1D, 0x21, if on { 0x11 } else { 0x00 }]);
        self
    }

    pub fn line(&mut self, text: &str) -> &mut Self {
        let clean = sanitize_ascii(text);
        self.buf.extend_from_slice(clean.as_bytes());
        self.buf.push(b'\n');
        self
    }

    pub fn wrapped_lines(&mut self, text: &str, cols: usize) -> &mut Self {
        for wrapped in wrap_text(&sanitize_ascii(text), cols) {
            self.buf.extend_from_slice(wrapped.as_bytes());
            self.buf.push(b'\n');
        }
        self
    }

    pub fn hr(&mut self, cols: usize) -> &mut Self {
        for _ in 0..cols {
            self.buf.push(b'-');
        }
        self.buf.push(b'\n');
        self
    }

    pub fn two_col(&mut self, left: &str, right: &str, cols: usize) -> &mut Self {
        let clean_left = sanitize_ascii(left);
        let clean_right = sanitize_ascii(right);
        let right_len = clean_right.len();

        if right_len + 1 >= cols {
            self.wrapped_lines(&clean_left, cols);
            let pad = cols.saturating_sub(right_len);
            for _ in 0..pad {
                self.buf.push(b' ');
            }
            self.buf.extend_from_slice(clean_right.as_bytes());
            self.buf.push(b'\n');
            return self;
        }

        let max_left = cols - right_len - 1;
        let wrapped = wrap_text(&clean_left, max_left);
        for (idx, part) in wrapped.iter().enumerate() {
            if idx == 0 {
                self.buf.extend_from_slice(part.as_bytes());
                let spaces = cols.saturating_sub(part.len() + right_len);
                for _ in 0..spaces {
                    self.buf.push(b' ');
                }
                self.buf.extend_from_slice(clean_right.as_bytes());
                self.buf.push(b'\n');
            } else {
                self.buf.extend_from_slice(part.as_bytes());
                self.buf.push(b'\n');
            }
        }
        self
    }

    pub fn feed(&mut self, lines: u8) -> &mut Self {
        self.buf.extend_from_slice(&[0x1B, 0x64, lines]);
        self
    }

    pub fn partial_cut(&mut self) -> &mut Self {
        self.buf.extend_from_slice(&[0x1D, 0x56, 66, 0]);
        self
    }

    pub fn kick_cash_drawer(&mut self) -> &mut Self {
        // ESC p m t1 t2: Pin 2 (0), 50ms ON (25 * 2ms), 500ms OFF (250 * 2ms)
        self.buf.extend_from_slice(&[0x1B, 0x70, 0, 25, 250]);
        self
    }

    pub fn raster_png(&mut self, png_bytes: &[u8], max_width_px: u32) -> Result<&mut Self, String> {
        let img = image::load_from_memory(png_bytes)
            .map_err(|e| format!("Failed to decode logo PNG: {e}"))?;

        let raw_rgba = img.to_rgba8();
        let (raw_w, raw_h) = raw_rgba.dimensions();
        if raw_w == 0 || raw_h == 0 {
            return Ok(self);
        }

        // Trim transparent/white outer padding so the visible logo centers
        // cleanly and does not introduce large vertical gaps on thermal paper.
        let mut min_x = raw_w;
        let mut min_y = raw_h;
        let mut max_x = 0u32;
        let mut max_y = 0u32;
        let mut has_ink = false;

        for (x, y, p) in raw_rgba.enumerate_pixels() {
            let alpha = p[3] as f32 / 255.0;
            let r = (p[0] as f32 * alpha) + (255.0 * (1.0 - alpha));
            let g = (p[1] as f32 * alpha) + (255.0 * (1.0 - alpha));
            let b = (p[2] as f32 * alpha) + (255.0 * (1.0 - alpha));
            let luma = (0.299 * r + 0.587 * g + 0.114 * b).round() as u8;
            if luma < 245 {
                has_ink = true;
                min_x = min_x.min(x);
                min_y = min_y.min(y);
                max_x = max_x.max(x);
                max_y = max_y.max(y);
            }
        }

        if !has_ink {
            return Ok(self);
        }

        let cropped = crop_imm(
            &raw_rgba,
            min_x,
            min_y,
            max_x - min_x + 1,
            max_y - min_y + 1,
        )
        .to_image();
        let (orig_w, orig_h) = cropped.dimensions();

        let target_w_raw = orig_w.min(max_width_px).max(8);
        let target_w = (target_w_raw / 8) * 8;
        let target_h = ((orig_h as f64) * (target_w as f64 / orig_w as f64))
            .round()
            .max(1.0) as u32;

        let rgba = DynamicImage::ImageRgba8(cropped)
            .resize_exact(target_w, target_h, FilterType::Triangle)
            .to_rgba8();
        let mut gray = GrayImage::new(target_w, target_h);

        for y in 0..target_h {
            for x in 0..target_w {
                let p = rgba.get_pixel(x, y);
                let alpha = p[3] as f32 / 255.0;
                // Composite onto white background so transparent pixels print white
                let r = (p[0] as f32 * alpha) + (255.0 * (1.0 - alpha));
                let g = (p[1] as f32 * alpha) + (255.0 * (1.0 - alpha));
                let b = (p[2] as f32 * alpha) + (255.0 * (1.0 - alpha));
                let luma = (0.299 * r + 0.587 * g + 0.114 * b).round() as u8;
                gray.put_pixel(x, y, Luma([luma]));
            }
        }

        // Use ESC * 33 (24-dot double-density column bit-image) instead of GS v 0
        // so printers that lack GS v 0 or have small raster buffers do not dump
        // raw bitmap bytes as GBK Chinese characters.
        let n_l = (target_w & 0xFF) as u8;
        let n_h = ((target_w >> 8) & 0xFF) as u8;

        // ESC 3 24: set line spacing to 24 dots for seamless strip joins
        self.buf.extend_from_slice(&[0x1B, 0x33, 24]);

        for y_band in (0..target_h).step_by(24) {
            self.buf.extend_from_slice(&[0x1B, 0x2A, 33, n_l, n_h]);
            for x in 0..target_w {
                for slice in 0..3u32 {
                    let mut byte = 0u8;
                    for bit in 0..8u32 {
                        let y = y_band + slice * 8 + bit;
                        if y < target_h && gray.get_pixel(x, y)[0] < 160 {
                            byte |= 1 << (7 - bit);
                        }
                    }
                    self.buf.push(byte);
                }
            }
            self.buf.push(b'\n');
        }

        // ESC 2: restore default line spacing, followed by a small 16-dot (~2mm)
        // breathing gap between the logo and the address header.
        self.buf.extend_from_slice(&[0x1B, 0x32, 0x1B, 0x4A, 16]);
        Ok(self)
    }

    pub fn build(self) -> Vec<u8> {
        self.buf
    }
}

impl Default for EscPosBuilder {
    fn default() -> Self {
        Self::new()
    }
}

pub fn sanitize_ascii(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '\u{2022}' | '\u{00B7}' => out.push('*'),
            '\u{2014}' | '\u{2013}' => out.push('-'),
            '\u{2018}' | '\u{2019}' => out.push('\''),
            '\u{201C}' | '\u{201D}' => out.push('"'),
            '\u{00A0}' => out.push(' '),
            '\r' => {}
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            '\n' => out.push(' '),
            _ => out.push('?'),
        }
    }
    out
}

fn wrap_text(text: &str, width: usize) -> Vec<String> {
    if width == 0 {
        return vec![String::new()];
    }
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return vec![String::new()];
    }
    let mut lines = Vec::new();
    let mut current = String::new();

    for word in trimmed.split_whitespace() {
        if word.len() > width {
            if !current.is_empty() {
                lines.push(std::mem::take(&mut current));
            }
            let mut start = 0;
            while start < word.len() {
                let end = (start + width).min(word.len());
                lines.push(word[start..end].to_string());
                start = end;
            }
            continue;
        }
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(std::mem::take(&mut current));
            current.push_str(word);
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn format_qty(qty: f64) -> String {
    if (qty - qty.round()).abs() < 1e-6 {
        format!("{}", qty.round() as i64)
    } else {
        format!("{qty:.2}")
    }
}

fn append_logo_or_brand(
    b: &mut EscPosBuilder,
    config: &PrinterConfig,
    logo_png: Option<&[u8]>,
) {
    if config.print_logo {
        if let Some(bytes) = logo_png {
            if b.raster_png(bytes, config.logo_max_width_px()).is_ok() {
                return;
            }
        }
    }
    b.bold(true).double_size(true).line("neverbe.").double_size(false).bold(false);
}

pub fn build_invoice_receipt(
    config: &PrinterConfig,
    data: &InvoiceReceiptData,
    logo_png: Option<&[u8]>,
) -> Vec<u8> {
    let cols = config.column_width();
    let copies = config.effective_copies();
    let mut b = EscPosBuilder::new();

    for copy_idx in 0..copies {
        b.init();
        b.align_center();
        append_logo_or_brand(&mut b, config, logo_png);
        b.line("330/4/10 New Kandy Road");
        b.line("Delgoda");
        b.line("+94 70 520 8999");
        b.line("+94 72 924 9999");
        b.line("info@neverbe.lk");

        b.align_left().hr(cols);
        b.align_center()
            .bold(true)
            .line(&format!("Order ID: {}", data.order_id.to_uppercase()))
            .bold(false);
        b.line(&data.created_at_formatted);
        b.align_left().hr(cols);

        for item in &data.items {
            let net_unit = (item.price - item.discount).max(0.0);
            let line_total = net_unit * item.quantity;
            let title = format!("{} x {}", format_qty(item.quantity), item.name);
            b.two_col(&title, &format!("{line_total:.2}"), cols);

            if let Some(variant) = &item.variant_name {
                let trimmed = variant.trim();
                if !trimmed.is_empty()
                    && !trimmed.eq_ignore_ascii_case("default")
                    && !trimmed.eq_ignore_ascii_case("standard")
                {
                    b.wrapped_lines(&trimmed.to_uppercase(), cols);
                }
            }
            if let Some(size) = &item.size {
                if !size.trim().is_empty() {
                    b.wrapped_lines(&format!("  Size: {}", size.trim()), cols);
                }
            }
            b.wrapped_lines(&format!("  @ Rs. {:.2} each", item.price), cols);
            if item.discount > 0.0 {
                b.wrapped_lines(
                    &format!("  Disc: -{:.2} = Rs. {:.2} each", item.discount, net_unit),
                    cols,
                );
            }
        }

        b.hr(cols);
        b.two_col("Subtotal:", &format!("{:.2}", data.subtotal), cols);
        if data.item_discount_total > 0.0 {
            b.two_col("Item Discount:", &format!("-{:.2}", data.item_discount_total), cols);
        }
        if data.promotion_discount > 0.0 {
            b.two_col("Promo Discount:", &format!("-{:.2}", data.promotion_discount), cols);
        }
        if data.fee > 0.0 {
            b.two_col("Fee:", &format!("{:.2}", data.fee), cols);
        }
        if data.is_fee_prepaid {
            b.two_col(
                "Prepaid Delivery:",
                &format!("-{:.2}", data.prepaid_shipping),
                cols,
            );
        }

        b.bold(true);
        b.two_col("TOTAL (LKR):", &format!("{:.2}", data.total), cols);
        if data.is_fee_prepaid {
            b.two_col("COD Due:", &format!("{:.2}", data.cod_balance), cols);
        }
        b.bold(false);

        b.hr(cols);
        b.wrapped_lines(&format!("Payment Method: {}", data.payment_method), cols);
        b.hr(cols);

        b.align_center();
        b.bold(true).line("Thank You for Shopping!").bold(false);
        b.align_left().hr(cols);
        b.bold(true).line("TERMS & CONDITIONS:").bold(false);
        b.wrapped_lines("* No exchange or refund on promo/discounted items.", cols);
        b.wrapped_lines("* Exchanges only for unworn items in original box & tags.", cols);
        b.wrapped_lines("* No cash refunds. Original receipt required.", cols);

        b.feed(4);
        if config.auto_cut {
            b.partial_cut();
        }
        if config.open_cash_drawer && copy_idx == 0 {
            b.kick_cash_drawer();
        }
    }

    b.build()
}

pub fn build_exchange_receipt(
    config: &PrinterConfig,
    data: &ExchangeReceiptData,
    logo_png: Option<&[u8]>,
) -> Vec<u8> {
    let cols = config.column_width();
    let copies = config.effective_copies();
    let mut b = EscPosBuilder::new();

    for copy_idx in 0..copies {
        b.init();
        b.align_center();
        append_logo_or_brand(&mut b, config, logo_png);
        b.bold(true).line("EXCHANGE & CREDIT RECEIPT").bold(false);
        b.line(&data.created_at_formatted);

        b.align_left().hr(cols);
        b.two_col("Exchange Ref:", &data.exchange_id, cols);
        b.two_col("Original Order:", &format!("#{}", data.original_order_id), cols);
        if let Some(cn) = &data.credit_note_id {
            if !cn.trim().is_empty() {
                b.two_col("Credit Note:", cn, cols);
            }
        }

        b.hr(cols);
        b.bold(true).line("RETURNED ITEMS").bold(false);
        for item in &data.returned_items {
            let line_total = (item.price - item.discount).max(0.0) * item.quantity;
            let size = item.size.as_deref().unwrap_or("-");
            let cond = item.condition.as_deref().unwrap_or("RESTOCKABLE");
            let label = format!("{} ({}) x{}", item.name, size, format_qty(item.quantity));
            b.two_col(&label, &format!("Rs. {line_total:.2}"), cols);
            b.wrapped_lines(&format!("  [{cond}]"), cols);
        }

        b.hr(cols);
        b.bold(true).line("REPLACEMENT ITEMS").bold(false);
        if data.replacement_items.is_empty() {
            b.line("None");
        } else {
            for item in &data.replacement_items {
                let line_total = (item.price - item.discount).max(0.0) * item.quantity;
                let size = item.size.as_deref().unwrap_or("-");
                let label = format!("{} ({}) x{}", item.name, size, format_qty(item.quantity));
                b.two_col(&label, &format!("Rs. {line_total:.2}"), cols);
            }
        }

        b.hr(cols);
        b.two_col("Return Total:", &format!("Rs. {:.2}", data.return_total), cols);
        b.two_col(
            "Replacement Total:",
            &format!("Rs. {:.2}", data.replacement_total),
            cols,
        );

        let diff = data.price_difference;
        let diff_label = if diff > 0.0 {
            "Balance Paid:"
        } else if diff < 0.0 {
            "Credit / Refund:"
        } else {
            "Even Exchange:"
        };
        b.bold(true);
        b.two_col(diff_label, &format!("Rs. {:.2}", diff.abs()), cols);
        b.bold(false);

        if diff < 0.0 {
            let method = data.refund_method.as_deref().unwrap_or("STORE_CREDIT");
            b.two_col("Method:", method, cols);
        }

        b.hr(cols);
        b.align_center();
        b.bold(true)
            .wrapped_lines("Thank you for shopping with neverbe.!", cols)
            .bold(false);
        b.line("Hotline: 070 520 8990");

        b.feed(4);
        if config.auto_cut {
            b.partial_cut();
        }
        if config.open_cash_drawer && copy_idx == 0 {
            b.kick_cash_drawer();
        }
    }

    b.build()
}

pub fn build_test_page(config: &PrinterConfig, logo_png: Option<&[u8]>) -> Vec<u8> {
    let cols = config.column_width();
    let mut b = EscPosBuilder::new();
    b.init();
    b.align_center();
    append_logo_or_brand(&mut b, config, logo_png);
    b.bold(true).line("THERMAL PRINTER TEST").bold(false);
    b.line(&format!("Paper: {}mm ({} chars/line)", config.paper_width_mm, cols));

    b.align_left().hr(cols);
    let ruler: String = (1..=cols).map(|i| char::from(b'0' + (i % 10) as u8)).collect();
    b.line(&ruler);
    b.two_col("Left Column", "Right Column", cols);
    b.two_col("Status:", "OK", cols);
    b.hr(cols);

    b.align_center();
    b.line("NEVERBE POS Desktop Ready");
    b.feed(4);
    if config.auto_cut {
        b.partial_cut();
    }
    if config.open_cash_drawer {
        b.kick_cash_drawer();
    }
    b.build()
}

pub fn build_cash_drawer_kick() -> Vec<u8> {
    let mut b = EscPosBuilder::new();
    b.buf.extend_from_slice(&[0x1B, 0x40]);
    b.kick_cash_drawer();
    b.build()
}
