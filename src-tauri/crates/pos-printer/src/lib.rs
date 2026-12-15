pub mod escpos;
pub mod spooler;
pub mod types;

pub use types::{
    ExchangeItemLine, ExchangeReceiptData, InvoiceReceiptData, InvoiceReceiptItem, PrinterConfig,
    PrinterInfo, PrinterTarget,
};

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
                    size: Some("42".to_string()),
                    quantity: 2.0,
                    price: 6500.0,
                    discount: 500.0,
                },
                InvoiceReceiptItem {
                    name: "Crew Socks".to_string(),
                    size: None,
                    quantity: 1.0,
                    price: 850.0,
                    discount: 0.0,
                },
            ],
            subtotal: 13850.0,
            item_discount_total: 1000.0,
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
        assert!(bytes.starts_with(&[0x1B, 0x40]), "must start with ESC @ init");
        assert!(
            bytes.windows(4).any(|w| w == [0x1D, 0x76, 0x30, 0x00]),
            "must include GS v 0 raster logo"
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
        assert!(text.contains("TOTAL (LKR):"));
        assert!(text.contains("12850.00"));
        assert!(text.contains("Payment Method: CASH"));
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
    fn list_printers_does_not_panic() {
        let _ = spooler::list_printers();
    }
}
