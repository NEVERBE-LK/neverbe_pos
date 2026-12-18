import React from "react";
import { Document, Page, Text, View, StyleSheet, Image } from "@react-pdf/renderer";
import { Order } from "@/model/Order";
import { formatSLDate } from "../utils/date";

interface InvoicePDFProps {
  order: Order;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Courier-Bold",
    fontSize: 7,
    paddingHorizontal: 4,
    paddingVertical: 4,
    color: "#000",
  },
  header: { textAlign: "center", marginBottom: 4 },
  hr: { borderBottomWidth: 0.5, borderColor: "#000", marginVertical: 2 },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderColor: "#000",
    paddingBottom: 1,
    marginBottom: 1,
  },
  tableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 1,
  },
  left: { flex: 3 },
  right: { flex: 1, textAlign: "right" },
  textCenter: { textAlign: "center" },
});

const POSInvoicePDF: React.FC<InvoicePDFProps> = ({ order }) => {
  if (!order?.items?.length) {
    return (
      <Document>
        <Page style={styles.page}>
          <Text>No Order Data</Text>
        </Page>
      </Document>
    );
  }

  // Raw subtotal BEFORE discounts
  const rawSubtotal = order.items.reduce(
    (acc, i) => acc + i.price * i.quantity,
    0
  );

  // Total of line-item discounts (`item.discount` is line total)
  const itemDiscountTotal = order.items.reduce(
    (acc, i) => acc + (i.discount || 0),
    0
  );
  const promotionDiscount = Number(order.promotionDiscount || 0);

  const isCOD =
    (order.paymentMethod || "").toLowerCase().includes("cod") ||
    (order.paymentMethod || "").toLowerCase().includes("cash on delivery");
  const isFeePrepaid = isCOD && !!order.deliveryFeePrepaid;
  const prepaidShipping = isFeePrepaid ? (order.shippingFee || 450) : 0;
  const codBalance = Math.max(0, (order.total || 0) - prepaidShipping);

  const logoSrc = typeof window !== "undefined" ? `${window.location.origin}/logo.png` : "/logo.png";

  return (
    <Document>
      <Page size={{ width: "48mm", height: "274mm" }} style={styles.page}>
        <View style={styles.header}>
          <Image src={logoSrc} style={{ width: 58, height: 14, alignSelf: "center", marginBottom: 4 }} />
          <Text style={{ fontSize: 7 }}>330/4/10 New Kandy Road</Text>
          <Text style={{ fontSize: 7 }}>Delgoda</Text>
          <Text style={{ fontSize: 7 }}>+94 70 520 8999</Text>
          <Text style={{ fontSize: 7 }}>+94 72 924 9999</Text>
          <Text style={{ fontSize: 7 }}>info@neverbe.lk</Text>
        </View>

        <View style={styles.hr} />

        {/* Order Info */}
        <Text style={[styles.textCenter, { marginBottom: 4, fontSize: 8 }]}>
          Order ID: {order.orderId.toUpperCase()}
        </Text>
        <Text style={[styles.textCenter, { marginBottom: 4, fontSize: 7 }]}>
          {formatSLDate(order.createdAt)}
        </Text>

        {/* Items List */}
        <View>
          <View style={styles.hr} />
          {order.items.map((item: any, idx: number) => {
            const qty = Number(item.quantity || 1);
            const lineDiscount = Number(item.discount || 0);
            const unitDiscount = qty > 0 ? lineDiscount / qty : lineDiscount;
            const hasDiscount = lineDiscount > 0;
            const netPrice = item.price - unitDiscount;
            return (
            <View key={idx} style={{ marginBottom: 3 }}>
              <View style={styles.tableRow}>
                <View style={[styles.left, { flexDirection: "row", alignItems: "flex-start" }]}>
                  {item.thumbnail && (
                    <Image
                      src={item.thumbnail}
                      style={{ width: 12, height: 12, marginRight: 4, objectFit: "contain" }}
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 7 }}>
                      {item.quantity} x {item.name}
                    </Text>
                    {item.variantName &&
                      !["default", "standard"].includes(
                        item.variantName.trim().toLowerCase(),
                      ) && (
                        <Text style={{ fontSize: 6, color: "#666" }}>
                          {item.variantName.trim().toUpperCase()}
                        </Text>
                      )}
                    {item.size && (
                      <Text style={{ fontSize: 6, color: "#666" }}>
                        Size: {item.size}
                      </Text>
                    )}
                    <Text style={{ fontSize: 6, color: "#666" }}>
                      @ Rs. {Number(item.price).toFixed(2)} each
                    </Text>
                    {hasDiscount && (
                      <Text style={{ fontSize: 6, color: "#666" }}>
                        Disc: -{unitDiscount.toFixed(2)} = Rs. {netPrice.toFixed(2)} each
                      </Text>
                    )}
                  </View>
                </View>
                <Text style={styles.right}>
                  {(netPrice * item.quantity).toFixed(2)}
                </Text>
              </View>
            </View>
          );
          })}
          <View style={styles.hr} />
        </View>

        <View style={styles.hr} />

        {/* Totals */}
        <View style={{ textAlign: "right", marginBottom: 4 }}>
          <Text style={{ fontSize: 7 }}>Subtotal: {rawSubtotal.toFixed(2)}</Text>
          {itemDiscountTotal > 0 && (
            <Text style={{ fontSize: 7 }}>
              Item Discount: -{itemDiscountTotal.toFixed(2)}
            </Text>
          )}
          {promotionDiscount > 0 && (
            <Text style={{ fontSize: 7 }}>
              Promo Discount: -{promotionDiscount.toFixed(2)}
            </Text>
          )}
          {/* If fee exists */}
          {(order.fee || 0) > 0 && (
            <Text style={{ fontSize: 7 }}>Fee: {order.fee.toFixed(2)}</Text>
          )}
          {isFeePrepaid && (
            <Text style={{ fontSize: 7 }}>
              Prepaid Delivery Fee: -{prepaidShipping.toFixed(2)}
            </Text>
          )}
          <Text style={{ fontSize: 8, fontWeight: "bold" }}>
            Total: {order.total.toFixed(2)}
          </Text>
          {isFeePrepaid && (
            <Text style={{ fontSize: 8, fontWeight: "bold" }}>
              COD Due: {codBalance.toFixed(2)}
            </Text>
          )}
        </View>

        <View style={styles.hr} />

        {/* Payments - check if 'paymentMethod' matches POS structure */}
        {/* If order has specific POS payment details, render them. Otherwise show generic */}
        <View style={{ marginBottom: 4 }}>
          <Text style={{ fontSize: 5 }}>
            Payment Method: {order.paymentMethod}
          </Text>
        </View>

        <View style={styles.hr} />
        {/* Footer */}
        <View style={styles.textCenter}>
          <Text style={{ fontSize: 7 }}>Thank You for Shopping!</Text>
        </View>
        <View style={[styles.hr, { marginTop: 3 }]} />
        <View style={{ marginTop: 2 }}>
          <Text style={{ fontSize: 5.5, fontWeight: "bold", marginBottom: 1 }}>
            TERMS & CONDITIONS:
          </Text>
          <Text style={{ fontSize: 5, color: "#444" }}>
            * No exchange or refund on promo/discounted items.
          </Text>
          <Text style={{ fontSize: 5, color: "#444" }}>
            * Exchanges only for unworn items in original box &amp; tags.
          </Text>
          <Text style={{ fontSize: 5, color: "#444" }}>
            * No cash refunds. Original receipt required.
          </Text>
        </View>
      </Page>
    </Document>
  );
};

export default POSInvoicePDF;

