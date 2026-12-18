pub mod detect;
pub mod escpos;
pub mod spooler;
pub mod types;

pub use types::{
    AutoDetectedPrinter, ExchangeItemLine, ExchangeReceiptData, InvoiceReceiptData,
    InvoiceReceiptItem, NetworkProbeResult, PrinterConfig, PrinterInfo, PrinterTarget,
};

pub fn auto_detect_printer() -> Result<AutoDetectedPrinter, String> {
    spooler::auto_detect_printer()
}

pub fn probe_network_printer(host: &str, port: u16) -> Result<NetworkProbeResult, String> {
    spooler::probe_network_printer(host, port)
}

pub fn print_invoice(
    config: &PrinterConfig,
    receipt: &InvoiceReceiptData,
    logo_png: Option<&[u8]>,
) -> Result<(), String> {
    let payload = escpos::build_invoice_receipt(config, receipt, logo_png);
    spooler::send_raw(&config.target, &payload)
}

pub fn print_exchange(
    config: &PrinterConfig,
    receipt: &ExchangeReceiptData,
    logo_png: Option<&[u8]>,
) -> Result<(), String> {
    let payload = escpos::build_exchange_receipt(config, receipt, logo_png);
    spooler::send_raw(&config.target, &payload)
}

pub fn print_test(config: &PrinterConfig, logo_png: Option<&[u8]>) -> Result<(), String> {
    let payload = escpos::build_test_page(config, logo_png);
    spooler::send_raw(&config.target, &payload)
}

pub fn kick_cash_drawer(target: &PrinterTarget) -> Result<(), String> {
    let payload = escpos::build_cash_drawer_kick();
    spooler::send_raw(target, &payload)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;
    use std::io::Write;
    use std::net::TcpListener;
    use std::thread;

    const TEST_LOGO_PNG: &[u8] = include_bytes!("../../../../public/logo.png");

    fn sample_invoice() -> InvoiceReceiptData {
        InvoiceReceiptData {
            order_id: "inv_test_001".to_string(),
            created_at_formatted: "15/12/2026, 12:45:00 pm".to_string(),
            items: vec![
                InvoiceReceiptItem {
                    name: "Neverbe Classic Leather Sneaker Black Edition".to_string(),
                    variant_name: Some("Triple Black".to_string()),
                    size: Some("42".to_string()),
                    quantity: 2.0,
                    price: 6500.0,
                    discount: 500.0,
                },
                InvoiceReceiptItem {
                    name: "Crew Socks".to_string(),
                    variant_name: None,
                    size: None,
                    quantity: 1.0,
                    price: 850.0,
                    discount: 0.0,
                },
            ],
            subtotal: 13850.0,
            item_discount_total: 1000.0,
            promotion_discount: 0.0,
            fee: 0.0,
            is_fee_prepaid: false,
            prepaid_shipping: 0.0,
            total: 12850.0,
            cod_balance: 0.0,
            payment_method: "CASH".to_string(),
        }
    }

    fn sample_exchange() -> ExchangeReceiptData {
        ExchangeReceiptData {
            exchange_id: "EX-0099".to_string(),
            original_order_id: "inv_test_001".to_string(),
            credit_note_id: Some("CN-0012".to_string()),
            created_at_formatted: "15/12/2026, 01:15:00 pm".to_string(),
            returned_items: vec![ExchangeItemLine {
                name: "Neverbe Sneaker".to_string(),
                size: Some("42".to_string()),
                quantity: 1.0,
                price: 6500.0,
                discount: 500.0,
                condition: Some("RESTOCKABLE".to_string()),
            }],
            replacement_items: vec![ExchangeItemLine {
                name: "Neverbe Runner".to_string(),
                size: Some("43".to_string()),
                quantity: 1.0,
                price: 7500.0,
                discount: 0.0,
                condition: None,
            }],
            return_total: 6000.0,
            replacement_total: 7500.0,
            price_difference: 1500.0,
            refund_method: None,
        }
    }

    #[test]
    fn invoice_receipt_58mm_contains_expected_commands_and_text() {
        let cfg = PrinterConfig {
            paper_width_mm: 58,
            copies: 1,
            auto_cut: true,
            open_cash_drawer: true,
            print_logo: true,
            ..Default::default()
        };
        let bytes = escpos::build_invoice_receipt(&cfg, &sample_invoice(), Some(TEST_LOGO_PNG));
        assert!(
            bytes.starts_with(&[0x1B, 0x40, 0x1C, 0x2E, 0x1B, 0x74, 0x00]),
            "must start with ESC @ + FS . + ESC t 0 init"
        );
        assert!(
            bytes.windows(3).any(|w| w == [0x1B, 0x2A, 33]),
            "must include ESC * 33 column bit-image logo"
        );
        assert!(
            bytes.windows(4).any(|w| w == [0x1D, 0x56, 66, 0]),
            "must include partial cut"
        );
        assert!(
            bytes.windows(5).any(|w| w == [0x1B, 0x70, 0, 25, 250]),
            "must include cash drawer kick"
        );
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("330/4/10 New Kandy Road"));
        assert!(text.contains("Order ID: INV_TEST_001"));
        assert!(text.contains("TRIPLE BLACK"));
        assert!(!text.contains("Variant:"));
        assert!(text.contains("Size: 42"));
        assert!(text.contains("TERMS & CONDITIONS:"));
        assert!(text.contains("promo/discounted"));
        assert!(text.contains("TOTAL (LKR):"));
        assert!(text.contains("12850.00"));
        assert!(text.contains("Payment Method: CASH"));
        assert!(
            !text.contains("recei\npt!"),
            "58mm footer must wrap cleanly without mid-word split"
        );
    }

    #[test]
    fn logo_raster_trims_padding_and_uses_compact_gap() {
        let cfg = PrinterConfig {
            paper_width_mm: 58,
            print_logo: true,
            ..Default::default()
        };
        let bytes = escpos::build_invoice_receipt(&cfg, &sample_invoice(), Some(TEST_LOGO_PNG));
        let strip_count = bytes.windows(3).filter(|w| *w == [0x1B, 0x2A, 33]).count();
        // Cropped artwork (~663x123) scaled to 240px wide is 45px tall => 2 strips of 24px
        assert_eq!(strip_count, 2, "trimmed logo should occupy 2 strips at 58mm");
        assert!(
            bytes.windows(5).any(|w| w == [0x1B, 0x32, 0x1B, 0x4A, 16]),
            "logo must end with ESC 2 + 16-dot small gap"
        );
    }

    #[test]
    fn invoice_receipt_80mm_multi_copy_only_kicks_drawer_once() {
        let cfg = PrinterConfig {
            paper_width_mm: 80,
            copies: 2,
            auto_cut: true,
            open_cash_drawer: true,
            print_logo: false,
            ..Default::default()
        };
        let bytes = escpos::build_invoice_receipt(&cfg, &sample_invoice(), Some(TEST_LOGO_PNG));
        let cut_count = bytes.windows(4).filter(|w| *w == [0x1D, 0x56, 66, 0]).count();
        let kick_count = bytes
            .windows(5)
            .filter(|w| *w == [0x1B, 0x70, 0, 25, 250])
            .count();
        assert_eq!(cut_count, 2);
        assert_eq!(kick_count, 1);

        assert_eq!(
            escpos::build_cash_drawer_kick(),
            vec![0x1B, 0x40, 0x1B, 0x70, 0, 25, 250]
        );
    }

    #[test]
    fn column_width_scales_across_58_80_112mm() {
        assert_eq!(PrinterConfig { paper_width_mm: 58, ..Default::default() }.column_width(), 32);
        assert_eq!(PrinterConfig { paper_width_mm: 80, ..Default::default() }.column_width(), 48);
        assert_eq!(PrinterConfig { paper_width_mm: 112, ..Default::default() }.column_width(), 64);
    }

    #[test]
    fn exchange_receipt_builds_valid_escpos_payload() {
        let cfg = PrinterConfig::default();
        let bytes = escpos::build_exchange_receipt(&cfg, &sample_exchange(), Some(TEST_LOGO_PNG));
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("EXCHANGE & CREDIT RECEIPT"));
        assert!(text.contains("EX-0099"));
        assert!(text.contains("#inv_test_001"));
        assert!(text.contains("CN-0012"));
        assert!(text.contains("Balance Paid:"));
        assert!(text.contains("Rs. 1500.00"));
    }

    #[test]
    fn test_page_builds_ruler_and_headers() {
        let cfg = PrinterConfig {
            paper_width_mm: 80,
            ..Default::default()
        };
        let bytes = escpos::build_test_page(&cfg, Some(TEST_LOGO_PNG));
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("THERMAL PRINTER TEST"));
        assert!(text.contains("Paper: 80mm (48 chars/line)"));
        assert!(text.contains("12345678901234567890"));
    }

    #[test]
    fn network_tcp_loopback_delivers_exact_bytes() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let port = listener.local_addr().unwrap().port();

        let cfg = PrinterConfig {
            target: PrinterTarget::Network {
                host: "127.0.0.1".to_string(),
                port,
            },
            paper_width_mm: 58,
            copies: 1,
            auto_cut: true,
            open_cash_drawer: false,
            print_logo: true,
        };
        let expected = escpos::build_test_page(&cfg, Some(TEST_LOGO_PNG));

        let handle = thread::spawn(move || {
            let (mut conn, _) = listener.accept().expect("accept");
            let mut received = Vec::new();
            conn.read_to_end(&mut received).expect("read");
            received
        });

        print_test(&cfg, Some(TEST_LOGO_PNG)).expect("network print_test");
        let received = handle.join().expect("join");
        assert_eq!(received, expected);
    }

    #[test]
    fn auto_detect_ranks_thermal_above_virtual_pdf_and_infers_size_and_cutter() {
        let make = |name: &str, is_default: bool, driver: Option<&str>, port: Option<&str>, form: Option<&str>, width: Option<u16>, hw_cut: Option<bool>| {
            let (is_thermal, thermal_score, detected_paper_width_mm, detected_auto_cutter) =
                detect::infer_thermal_profile(name, driver, port, form, width, hw_cut);
            PrinterInfo {
                name: name.to_string(),
                is_default,
                status: None,
                driver: driver.map(str::to_string),
                port: port.map(str::to_string),
                is_thermal,
                thermal_score,
                detected_paper_width_mm,
                detected_auto_cutter,
            }
        };

        let pdf = make("Microsoft Print to PDF", true, Some("Microsoft Print To PDF"), Some("PORTPROMPT:"), Some("A4"), Some(210), None);
        let xp58 = make("POS-58", false, Some("POS-58"), Some("USB001"), None, None, None);
        let epson80 = make("EPSON TM-T82 Receipt", false, Some("EPSON TM-T82"), Some("ESDPRT001"), Some("Roll Paper 80 x 297 mm"), Some(80), None);

        assert!(!pdf.is_thermal);
        assert!(xp58.is_thermal);
        assert_eq!(xp58.detected_paper_width_mm, Some(58));
        assert_eq!(xp58.detected_auto_cutter, Some(false));

        assert!(epson80.is_thermal);
        assert_eq!(epson80.detected_paper_width_mm, Some(80));
        assert_eq!(epson80.detected_auto_cutter, Some(true));

        let picked = detect::select_best_printer(vec![pdf, xp58, epson80]);
        assert_eq!(picked.printer.as_ref().map(|p| p.name.as_str()), Some("EPSON TM-T82 Receipt"));
        assert_eq!(picked.paper_width_mm, 80);
        assert!(picked.auto_cut);
    }

    #[test]
    fn cups_lpoptions_parses_page_size_and_cutter() {
        let sample = "\
PageSize/Media Size: X58MM *X80MM
CutMedia/Cut Media: NoCut *PageEnd
";
        let (form, width, cut) = spooler::parse_cups_lpoptions(sample);
        assert_eq!(form.as_deref(), Some("X80MM"));
        assert_eq!(width, Some(80));
        assert_eq!(cut, Some(true));

        let sample_nocut = "\
PageSize/Media Size: *w164h567
CutMedia/Cut Media: *None PageEnd
";
        let (_, width2, cut2) = spooler::parse_cups_lpoptions(sample_nocut);
        assert_eq!(width2, Some(58));
        assert_eq!(cut2, Some(false));
    }

    #[test]
    fn network_probe_reads_escpos_cutter_and_model_name() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let port = listener.local_addr().unwrap().port();

        let handle = thread::spawn(move || {
            let (mut conn, _) = listener.accept().expect("accept");
            let mut cmd1 = [0u8; 3];
            conn.read_exact(&mut cmd1).expect("read GS I 2");
            assert_eq!(cmd1, [0x1D, 0x49, 0x02]);
            // Bit 1 (0x02) = auto-cutter present
            conn.write_all(&[0x02]).expect("write type id");
            conn.flush().unwrap();

            let mut cmd2 = [0u8; 3];
            conn.read_exact(&mut cmd2).expect("read GS I 67");
            assert_eq!(cmd2, [0x1D, 0x49, 0x43]);
            conn.write_all(b"_TM-T82III\0").expect("write model");
            conn.flush().unwrap();
        });

        let res = probe_network_printer("127.0.0.1", port).expect("probe");
        handle.join().expect("join");
        assert!(res.reachable);
        assert_eq!(res.model_name.as_deref(), Some("TM-T82III"));
        assert_eq!(res.detected_paper_width_mm, Some(80));
        assert_eq!(res.detected_auto_cutter, Some(true));
    }

    #[test]
    fn list_printers_does_not_panic() {
        let _ = spooler::list_printers();
    }
}
