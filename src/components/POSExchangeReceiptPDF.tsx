import React from "react";
import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer";
import { formatSLDate } from "../utils/date";

const styles = StyleSheet.create({
  page: {
    width: "48mm",
    paddingHorizontal: "2mm",
    paddingVertical: "3mm",
    fontFamily: "Helvetica",
    fontSize: 7,
    color: "#000",
  },
  header: {
    textAlign: "center",
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#000",
    borderBottomStyle: "dashed",
    paddingBottom: 4,
  },
  title: { fontSize: 11, fontWeight: "bold", marginBottom: 1 },
  subtitle: { fontSize: 7, textTransform: "uppercase" },
  section: {
    marginVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#000",
    borderBottomStyle: "dashed",
    paddingBottom: 4,
  },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  bold: { fontWeight: "bold" },
  itemRow: { marginBottom: 3 },
  footer: { textAlign: "center", marginTop: 6, fontSize: 6.5 },
});

interface POSExchangeReceiptPDFProps {
  exchange: any;
  creditNote?: any;
}

export default function POSExchangeReceiptPDF({ exchange, creditNote }: POSExchangeReceiptPDFProps) {
  const diff = Number(exchange?.priceDifference || 0);
  const logoSrc = typeof window !== "undefined" ? `${window.location.origin}/logo.png` : "/logo.png";
  return (
    <Document>
      <Page size={{ width: 136, height: 600 }} style={styles.page}>
        <View style={styles.header}>
          <Image src={logoSrc} style={{ width: 58, height: 14, alignSelf: "center", marginBottom: 2 }} />
          <Text style={styles.subtitle}>EXCHANGE & CREDIT RECEIPT</Text>
          <Text>{formatSLDate(exchange?.createdAt || new Date().toISOString())}</Text>
        </View>

        <View style={styles.section}>
          <View style={styles.row}>
            <Text style={styles.bold}>Exchange Ref:</Text>
            <Text>{exchange?.id}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.bold}>Original Order:</Text>
            <Text>#{exchange?.originalOrderId}</Text>
          </View>
          {creditNote?.id && (
            <View style={styles.row}>
              <Text style={styles.bold}>Credit Note:</Text>
              <Text>{creditNote.id}</Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={[styles.bold, { marginBottom: 3 }]}>RETURNED ITEMS</Text>
          {(exchange?.returnedItems || []).map((it: any, i: number) => (
            <View key={i} style={styles.itemRow}>
              <Text>
                {it.name} ({it.size || "-"}) x{it.quantity} [{it.condition || "RESTOCKABLE"}]
              </Text>
              <Text>Rs. {((it.price - (it.discount || 0)) * it.quantity).toLocaleString()}</Text>
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={[styles.bold, { marginBottom: 3 }]}>REPLACEMENT ITEMS</Text>
          {(exchange?.replacementItems || []).length === 0 ? (
            <Text>None</Text>
          ) : (
            (exchange?.replacementItems || []).map((it: any, i: number) => (
              <View key={i} style={styles.itemRow}>
                <Text>
                  {it.name} ({it.size || "-"}) x{it.quantity}
                </Text>
                <Text>Rs. {((it.price - (it.discount || 0)) * it.quantity).toLocaleString()}</Text>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.row}>
            <Text>Return Total:</Text>
            <Text>Rs. {Number(exchange?.returnTotal || 0).toLocaleString()}</Text>
          </View>
          <View style={styles.row}>
            <Text>Replacement Total:</Text>
            <Text>Rs. {Number(exchange?.replacementTotal || 0).toLocaleString()}</Text>
          </View>
          <View style={[styles.row, { marginTop: 2 }]}>
            <Text style={styles.bold}>
              {diff > 0 ? "Balance Paid:" : diff < 0 ? "Credit / Refund:" : "Even Exchange:"}
            </Text>
            <Text style={styles.bold}>Rs. {Math.abs(diff).toLocaleString()}</Text>
          </View>
          {diff < 0 && (
            <View style={styles.row}>
              <Text>Method:</Text>
              <Text>{creditNote?.refundMethod || exchange?.refundMethod || "STORE_CREDIT"}</Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text>Thank you for shopping with neverbe.!</Text>
          <Text>Hotline: 070 520 8990</Text>
        </View>
      </Page>
    </Document>
  );
}
