import React, { useState, useEffect, useMemo } from "react";
import { Modal, Button, Select, Input, InputNumber, Table, Spin, Switch } from "antd";
import { POS_FULLSCREEN_MODAL_PROPS } from "./fullscreenModalProps";
import { IconX, IconPlus, IconTrash, IconPrinter, IconSend, IconCheck } from "@tabler/icons-react";
import { usePOS } from "../context/POSContext";
import { usePOSAuth } from "@/context/POSAuthContext";
import { POSPayment, POSPaymentMethod } from "@/model/POSTypes";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { pdf } from "@react-pdf/renderer";
import POSInvoicePDF from "./POSInvoicePDF";
import { Order } from "@/model/Order";
import { getPrinterSettings, isTauriApp, printInvoiceDirect } from "@/lib/printer";

export default function POSPaymentForm() {
  const { currentUser } = usePOSAuth();
  const {
    items,
    invoiceId,
    showPaymentDialog,
    selectedStockId,
    closePaymentDialog,
    loadCart,
    regenerateInvoiceId,
    placePOSOrder,
    promoEvaluation,
  } = usePOS();

  const [payments, setPayments] = useState<POSPayment[]>([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("cash");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [loading, setLoading] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<POSPaymentMethod[]>([]);
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const desktopMode = isTauriApp();
  const [eBillPhone, setEBillPhone] = useState("");
  const [eBillSending, setEBillSending] = useState(false);
  const [eBillSent, setEBillSent] = useState(false);
  const [receiptMode, setReceiptMode] = useState<"choice" | "physical" | "ebill">(
    desktopMode ? "choice" : "ebill",
  );
  const [chargeCustomerFee, setChargeCustomerFee] = useState(true);
  const [initialPrintedOrderId, setInitialPrintedOrderId] = useState<string | null>(null);

  const itemsTotal = useMemo(
    () => items.reduce((acc, i) => acc + i.quantity * i.price, 0),
    [items],
  );
  const totalDiscount = useMemo(
    () => items.reduce((acc, i) => acc + (i.discount || 0), 0),
    [items],
  );
  const promoDiscount = promoEvaluation.totalPromotionDiscount;
  const paymentsTotal = useMemo(
    () => payments.reduce((acc, p) => acc + p.amount, 0),
    [payments],
  );
  const subtotal = useMemo(
    () => Math.max(0, itemsTotal - totalDiscount - promoDiscount),
    [itemsTotal, totalDiscount, promoDiscount],
  );

  const availableMethods = useMemo(() => {
    const list = [...paymentMethods];
    if (!list.some((m) => m.name.toLowerCase().includes("exchange") || m.name.toLowerCase().includes("credit"))) {
      list.push({
        paymentId: "pm-credit",
        name: "Store Credit",
        fee: 0,
        customerFee: 0,
        status: "ACTIVE",
        available: ["pos", "store"],
        createdAt: "",
      });
    }
    return list;
  }, [paymentMethods]);

  const selectedMethod = useMemo(() => {
    return availableMethods.find(
      (m) => m.name.toLowerCase() === selectedPaymentMethod.toLowerCase(),
    );
  }, [selectedPaymentMethod, availableMethods]);

  const hasCustomerFee = useMemo(() => {
    return chargeCustomerFee && !!(selectedMethod && (selectedMethod.customerFee || 0) > 0);
  }, [selectedMethod, chargeCustomerFee]);

  const customerFee = useMemo(() => {
    if (!chargeCustomerFee) return 0;
    return payments.reduce((acc, p) => {
      const method = paymentMethods.find((m) => m.paymentId === p.paymentMethodId);
      const feePercent = method?.customerFee || 0;
      const fee = p.amount * (feePercent / (100 + feePercent));
      return acc + fee;
    }, 0);
  }, [payments, paymentMethods, chargeCustomerFee]);

  const basePaid = useMemo(() => {
    return payments.reduce((acc, p) => {
      const method = paymentMethods.find((m) => m.paymentId === p.paymentMethodId);
      const feePercent = chargeCustomerFee ? (method?.customerFee || 0) : 0;
      const fee = p.amount * (feePercent / (100 + feePercent));
      return acc + (p.amount - fee);
    }, 0);
  }, [payments, paymentMethods, chargeCustomerFee]);

  const pendingBaseAmount = useMemo(() => {
    return Math.max(0, subtotal - basePaid);
  }, [subtotal, basePaid]);

  const grandTotal = subtotal + customerFee;
  const pendingDue = grandTotal - paymentsTotal;

  const isKokoSelected = useMemo(() => {
    if (!selectedMethod) return false;
    const id = (selectedMethod.paymentId || "").toLowerCase();
    const name = (selectedMethod.name || "").toLowerCase();
    return id === "pm-006" || name.includes("koko");
  }, [selectedMethod]);

  const preCalculatedAmount = useMemo(() => {
    if (!selectedMethod || pendingBaseAmount <= 0) return 0;
    const feePercent = chargeCustomerFee ? (selectedMethod.customerFee || 0) : 0;
    const fee = pendingBaseAmount * (feePercent / 100);
    return Math.round((pendingBaseAmount + fee) * 100) / 100;
  }, [selectedMethod, pendingBaseAmount, chargeCustomerFee]);

  // Auto-prefill payment amount for methods without customer fee (like cash or waived fee)
  useEffect(() => {
    if (!hasCustomerFee && pendingDue > 0) {
      setPaymentAmount(Math.round(pendingDue * 100) / 100 + "");
    } else {
      setPaymentAmount("");
    }
  }, [selectedPaymentMethod, hasCustomerFee, pendingDue]);

  const fetchPaymentMethods = async () => {
    const cacheKey = "neverbePOSPaymentMethodsCache";
    try {
      if (navigator.onLine) {
        const { data } = await api.get("/api/v1/pos/payment-methods");
        if (Array.isArray(data)) {
          setPaymentMethods(data);
          localStorage.setItem(cacheKey, JSON.stringify(data));
        }
      } else {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setPaymentMethods(JSON.parse(cached));
        }
      }
    } catch (error) {
      console.error("Failed to fetch payment methods:", error);
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        setPaymentMethods(JSON.parse(cached));
      } else {
        toast.error("Could not load payment methods");
      }
    }
  };

  useEffect(() => {
    if (showPaymentDialog && currentUser) {
      fetchPaymentMethods();
    }
    return () => {
      if (invoiceUrl) URL.revokeObjectURL(invoiceUrl);
    };
  }, [showPaymentDialog, currentUser]);

  useEffect(() => {
    return () => {
      if (invoiceUrl) URL.revokeObjectURL(invoiceUrl);
    };
  }, [invoiceUrl]);

  const handleAddPayment = () => {
    const amount = hasCustomerFee
      ? preCalculatedAmount
      : parseFloat(paymentAmount);

    if (isNaN(amount) || amount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    if (
      selectedPaymentMethod !== "cash" &&
      !hasCustomerFee &&
      amount > pendingDue + 0.5
    ) {
      toast.error("Amount exceeds the due amount");
      return;
    }

    if (selectedPaymentMethod === "card" && cardNumber.length !== 4) {
      toast.error("Please enter the last 4 digits of the card");
      return;
    }

    if (isKokoSelected && !referenceId.trim()) {
      toast.error("Please enter the KOKO Payment Reference ID");
      return;
    }

    const method = availableMethods.find(
      (m) => m.name.toLowerCase() === selectedPaymentMethod,
    );

    const newPayment: POSPayment = {
      id: Date.now().toString().slice(-4),
      paymentMethod: selectedPaymentMethod,
      paymentMethodId: method?.paymentId || "",
      amount,
      cardNumber: cardNumber || "None",
      ...(referenceId.trim() && { referenceId: referenceId.trim() }),
    };

    setPayments([...payments, newPayment]);
    setPaymentAmount("");
    setCardNumber("");
    setReferenceId("");
    setSelectedPaymentMethod("cash");
  };

  const handleRemovePayment = (id: string) => {
    setPayments(payments.filter((p) => p.id !== id));
  };

  const handlePlaceOrder = async () => {
    if (paymentsTotal < grandTotal) {
      toast.error("Payment amount is less than total");
      return;
    }

    setLoading(true);
    setInitialPrintedOrderId(null);
    try {
      const transactionFeeCharge = payments.reduce((acc, payment) => {
        const method = paymentMethods.find(
          (m) => m.name.toLowerCase() === payment.paymentMethod.toLowerCase(),
        );
        const feePercent = method?.fee || 0;
        return acc + payment.amount * (feePercent / 100);
      }, 0);

      const order = {
        orderId: invoiceId?.toLowerCase(),
        items: items.map((i) => ({
          itemId: i.itemId,
          bPrice: i.bPrice,
          variantId: i.variantId,
          name: i.name,
          variantName: i.variantName || i.size || "Default",
          size: i.size,
          quantity: i.quantity,
          price: i.price,
          discount: i.discount,
          brand: i.brand,
          category: i.category,
        })),
        fee: customerFee,
        shippingFee: 0,
        discount: totalDiscount + promoDiscount,
        promotionDiscount: promoDiscount,
        appliedPromotionIds: promoEvaluation.appliedPromotionIds,
        ...(promoEvaluation.appliedPromotionIds[0] && {
          appliedPromotionId: promoEvaluation.appliedPromotionIds[0],
        }),
        paymentReceived: payments,
        from: "Store",
        stockId: selectedStockId,
        status: "Completed",
        paymentStatus: "Paid",
        paymentMethod:
          payments.length > 1
            ? "MIXED"
            : payments[0]?.paymentMethod?.toUpperCase(),
        ...(payments.length === 1 && {
          paymentMethodId: payments[0].paymentMethodId,
        }),
        total: Math.round(grandTotal * 100) / 100,
        transactionFeeCharge: Math.round(transactionFeeCharge * 100) / 100,
      };

      const data = await placePOSOrder(order);

      if (data.order) {
        if (data.isOffline) {
          toast.success("Order saved offline. Will sync when back online!");
        } else {
          toast.success("Order created successfully!");
        }
        setCompletedOrder(data.order);

        if (isTauriApp()) {
          const printerSettings = getPrinterSettings();
          if (printerSettings.autoPrintOnCheckout) {
            void printInvoiceDirect(data.order, {
              openCashDrawer: printerSettings.openCashDrawerOnCash,
              settingsOverride: printerSettings,
            })
              .then(() => {
                setInitialPrintedOrderId(data.order.orderId);
                toast.success("Receipt sent to thermal printer");
              })
              .catch((printErr: any) => {
                toast.error(
                  printErr?.message ||
                    String(printErr) ||
                    "Auto-print failed — tap PRINT THERMAL to retry",
                );
              });
          }
        }
      }

      regenerateInvoiceId();
      setPayments([]);
      setPaymentAmount("");
      setCardNumber("");
      setChargeCustomerFee(true);
      loadCart();
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "Failed to place order");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setPayments([]);
    setPaymentAmount("");
    setCardNumber("");
    setInvoiceUrl(null);
    setCompletedOrder(null);
    setEBillPhone("");
    setEBillSent(false);
    setReceiptMode(desktopMode ? "choice" : "ebill");
    setChargeCustomerFee(true);
    setInitialPrintedOrderId(null);
    closePaymentDialog();
  };

  const generatePhysicalBill = async () => {
    if (!completedOrder) return;
    if (isTauriApp()) {
      const isInitialPrint = initialPrintedOrderId !== completedOrder.orderId;
      const printerSettings = getPrinterSettings();
      try {
        await printInvoiceDirect(completedOrder, {
          openCashDrawer: isInitialPrint && printerSettings.openCashDrawerOnCash,
          settingsOverride: printerSettings,
        });
        if (isInitialPrint) {
          setInitialPrintedOrderId(completedOrder.orderId);
        }
        toast.success(isInitialPrint ? "Receipt printed!" : "Receipt reprinted!");
      } catch (err: any) {
        console.error(err);
        toast.error(err?.message || String(err) || "Failed to print receipt");
      }
      return;
    }
    setReceiptMode("physical");
    try {
      const blob = await pdf(<POSInvoicePDF order={completedOrder} />).toBlob();
      const url = URL.createObjectURL(blob);
      setInvoiceUrl(url);
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate PDF");
    }
  };

  const handleSendEBill = async () => {
    if (!eBillPhone.trim() || eBillPhone.length < 9) {
      toast.error("Please enter a valid phone number");
      return;
    }
    setEBillSending(true);
    try {
      await api.post("/api/v1/pos/ebill", {
        orderId: completedOrder?.orderId,
        phone: eBillPhone.trim(),
      });
      toast.success("eBill sent successfully!");
      setEBillSent(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to send eBill");
    } finally {
      setEBillSending(false);
    }
  };

  const paymentColumns = [
    { title: "ID", dataIndex: "id", key: "id" },
    {
      title: "Method",
      dataIndex: "paymentMethod",
      key: "paymentMethod",
      render: (method: string) => (
        <span className="font-bold uppercase">{method}</span>
      ),
    },
    {
      title: "Card / Ref",
      key: "reference",
      render: (_: any, record: POSPayment) => {
        if (record.referenceId) {
          return (
            <span className="font-mono text-xs font-bold bg-surface px-2 py-0.5 rounded border border-card-border">
              {record.referenceId}
            </span>
          );
        }
        if (record.cardNumber && record.cardNumber !== "None") {
          return <span className="font-mono text-xs">•••• {record.cardNumber}</span>;
        }
        return <span className="text-text-muted">-</span>;
      },
    },
    {
      title: "Amount (LKR)",
      dataIndex: "amount",
      key: "amount",
      align: "right" as const,
      render: (amount: number) => (
        <span className="font-bold font-mono">{amount.toLocaleString()}</span>
      ),
    },
    {
      title: "Action",
      key: "action",
      align: "center" as const,
      render: (_: any, record: POSPayment) => (
        <button
          onClick={() => handleRemovePayment(record.id)}
          className="text-text-muted hover:text-red-600 transition-colors bg-transparent border-none cursor-pointer"
        >
          <IconTrash size={16} />
        </button>
      ),
    },
  ];

  return (
    <Modal
      {...POS_FULLSCREEN_MODAL_PROPS}
      open={showPaymentDialog}
      onCancel={handleClose}
      footer={null}
      closeIcon={null}
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/15 bg-brand text-[#f7f6f2] shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-white/12 border border-white/20 flex items-center justify-center font-bold text-xs text-[#f7f6f2] shrink-0 font-mono">
            Rs
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/75 font-mono">
                PAYMENT TENDER
              </span>
              {invoiceId && (
                <span className="bg-white/12 text-[#f7f6f2] border border-white/20 font-mono text-[10px] font-bold px-2 py-0.5 rounded">
                  #{invoiceId.toUpperCase()}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#f7f6f2] tracking-tight leading-tight m-0 truncate font-display">
              {completedOrder ? "Order Receipt Dispatch" : "Complete Transaction"}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="flex items-center justify-center w-8 h-8 rounded-full text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Content */}
      <div className="p-3.5 sm:p-6 flex-1 min-h-0 overflow-y-auto bg-card">
        {loading ? (
          <div className="flex justify-center items-center py-24">
            <Spin size="large" />
          </div>
        ) : completedOrder ? (
          <div className="flex flex-col gap-6 items-center w-full py-2">
            <div className="text-center w-full bg-brand text-[#f7f6f2] border border-white/15 rounded-2xl p-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand via-emerald-400 to-brand" />
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand text-white border border-emerald-400/30 text-[10px] font-bold tracking-widest uppercase mb-2 font-mono">
                VERIFIED TRANSACTION
              </div>
              <h3 className="text-[#f7f6f2] font-bold text-2xl tracking-tight mb-1 font-display">
                Order Completed Successfully
              </h3>
              <p className="text-white/75 text-xs font-semibold uppercase tracking-wider font-mono">
                Order #{completedOrder.orderId?.toUpperCase()} · LKR {completedOrder.total?.toLocaleString()}
              </p>
            </div>

            {receiptMode === "choice" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full px-0 sm:px-2 py-2 sm:py-4 max-w-xl">
                {desktopMode && (
                  <button
                    type="button"
                    onClick={generatePhysicalBill}
                    className="group flex flex-col items-center justify-center p-5 rounded-2xl border-2 border-card-border bg-card hover:border-brand hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 w-full gap-2.5 cursor-pointer"
                  >
                    <div className="w-16 h-16 rounded-xl bg-surface border border-card-border flex items-center justify-center text-text-main group-hover:bg-brand group-hover:text-white group-hover:border-brand transition-colors duration-200">
                      <IconPrinter size={32} />
                    </div>
                    <div className="flex flex-col items-center">
                      <span className="font-bold text-sm text-text-main tracking-tight uppercase font-mono">PRINT THERMAL</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted mt-0.5 font-mono">Physical Receipt</span>
                    </div>
                  </button>
                )}

                <button
                  onClick={() => setReceiptMode("ebill")}
                  className="group flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-card-border bg-card hover:border-brand hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 w-full gap-3 cursor-pointer"
                >
                  <div className="w-16 h-16 rounded-xl bg-surface border border-card-border flex items-center justify-center text-text-main group-hover:bg-brand group-hover:text-white group-hover:border-brand transition-colors duration-200">
                    <IconSend size={32} />
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="font-bold text-sm text-text-main tracking-tight uppercase font-mono">SEND eBILL SMS</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted mt-0.5 font-mono">Instant Digital SMS</span>
                  </div>
                </button>
              </div>
            )}

            {desktopMode && receiptMode === "physical" && invoiceUrl && (
              <div className="w-full h-[450px] border border-card-border bg-surface flex items-center justify-center relative rounded-2xl overflow-hidden mt-2">
                <iframe
                  src={invoiceUrl}
                  width="100%"
                  height="100%"
                  style={{ border: "none" }}
                  title="Invoice Preview"
                />
              </div>
            )}

            {receiptMode === "ebill" && (
              <div className="w-full flex flex-col gap-4 items-center max-w-sm mt-4 border-2 border-card-border p-6 rounded-2xl bg-card shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-panel flex items-center justify-center text-brand">
                  <IconSend size={24} />
                </div>
                <div className="w-full">
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-muted mb-2 font-mono">
                    Customer Phone Number
                  </p>
                  <Input
                    placeholder="e.g. 0771234567"
                    value={eBillPhone}
                    onChange={(e) => setEBillPhone(e.target.value)}
                    disabled={eBillSent}
                    className="rounded-[10px] h-[46px] font-bold text-base text-center font-mono"
                  />
                </div>
                <Button
                  type="primary"
                  icon={eBillSent ? undefined : <IconSend size={18} />}
                  onClick={handleSendEBill}
                  loading={eBillSending}
                  disabled={eBillSent || !eBillPhone.trim()}
                  className="rounded-[10px] h-[46px] w-full font-bold tracking-widest text-xs uppercase text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted transition-colors font-mono"
                >
                  {eBillSent ? "SMS SENT!" : "DISPATCH RECEIPT"}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Payments List & Add Payment Form (7 cols) */}
            <div className="lg:col-span-7 flex flex-col gap-4">
              {/* Payments Table */}
              <div className="border border-card-border rounded-2xl overflow-hidden shadow-xs bg-card">
                <div className="px-4 py-2.5 bg-surface border-b border-card-border flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-sub font-mono">
                    Allocated Payments
                  </span>
                  <span className="text-[10px] font-bold text-text-muted font-mono">
                    {payments.length} {payments.length === 1 ? "entry" : "entries"}
                  </span>
                </div>
                <div className="hidden sm:block">
                  <Table
                    dataSource={payments}
                    columns={paymentColumns}
                    rowKey="id"
                    size="small"
                    pagination={false}
                    locale={{ emptyText: "No payments added yet" }}
                  />
                </div>
                <div className="sm:hidden">
                  {payments.length === 0 ? (
                    <div className="p-4 text-center text-xs text-text-muted">
                      No payments added yet
                    </div>
                  ) : (
                    <div className="divide-y divide-card-border">
                      {payments.map((record) => (
                        <div
                          key={record.id}
                          className="p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold uppercase block text-text-main">
                              {record.paymentMethod}
                            </span>
                            <span className="text-[11px] font-mono text-text-sub">
                              {record.referenceId
                                ? record.referenceId
                                : record.cardNumber && record.cardNumber !== "None"
                                  ? `•••• ${record.cardNumber}`
                                  : `#${record.id}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold text-text-main">
                              Rs. {record.amount.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemovePayment(record.id)}
                              className="text-text-muted hover:text-red-600 p-1 bg-transparent border-none cursor-pointer"
                            >
                              <IconTrash size={15} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Add Payment Form */}
              <div className="p-4 bg-surface border border-card-border rounded-2xl">
                <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-sub block mb-3 font-mono">
                  + Add Payment Tender
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  {/* Payment Method Selector */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                      Method
                    </span>
                    <Select
                      value={selectedPaymentMethod}
                      onChange={(value) => {
                        setSelectedPaymentMethod(value);
                        setReferenceId("");
                        setCardNumber("");
                      }}
                      className="[&_.ant-select-selector]:!rounded-[10px] h-[42px] font-bold w-full"
                      options={availableMethods.map((m) => ({
                        value: m.name.toLowerCase(),
                        label: m.name,
                      }))}
                    />
                  </div>

                  {/* Customer Fee Switch (if applicable) */}
                  {selectedMethod && (selectedMethod.customerFee || 0) > 0 && (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted whitespace-nowrap font-mono">
                        Customer Fee ({selectedMethod.customerFee}%)
                      </span>
                      <div className="flex items-center justify-between px-3 h-[42px] bg-card border border-card-border rounded-[10px]">
                        <span className="text-xs font-bold text-text-sub">Charge Fee</span>
                        <Switch
                          checked={chargeCustomerFee}
                          onChange={(checked) => setChargeCustomerFee(checked)}
                          className={chargeCustomerFee ? "!bg-brand" : "!bg-border-strong"}
                        />
                      </div>
                    </div>
                  )}

                  {/* Card Last 4 Digits (if Card) */}
                  {selectedPaymentMethod === "card" && (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                        Card Last 4 <span className="text-red-600">*</span>
                      </span>
                      <Input
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value.slice(0, 4))}
                        maxLength={4}
                        placeholder="e.g. 4242"
                        className="rounded-[10px] h-[42px] font-mono font-bold w-full"
                      />
                    </div>
                  )}

                  {/* Reference ID / Note Input */}
                  {isKokoSelected ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-main font-mono">
                          KOKO Reference ID <span className="text-red-600">*</span>
                        </span>
                        <span className="text-[9px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 font-mono">
                          Required
                        </span>
                      </div>
                      <Input
                        value={referenceId}
                        onChange={(e) => setReferenceId(e.target.value)}
                        placeholder="Enter KOKO Payment / Order ID"
                        className="rounded-[10px] h-[42px] font-mono font-bold text-xs w-full border-border-strong focus:border-brand"
                        autoFocus
                      />
                    </div>
                  ) : selectedPaymentMethod === "card" ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                        Reference / Slip ID
                      </span>
                      <Input
                        value={referenceId}
                        onChange={(e) => setReferenceId(e.target.value)}
                        placeholder="Optional (terminal slip #)"
                        className="rounded-[10px] h-[42px] font-medium text-xs w-full"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                        Reference / Note
                      </span>
                      <Input
                        value={referenceId}
                        onChange={(e) => setReferenceId(e.target.value)}
                        placeholder="Optional"
                        className="rounded-[10px] h-[42px] font-medium text-xs w-full"
                      />
                    </div>
                  )}

                  {/* Amount / Amount to Collect */}
                  {hasCustomerFee ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-emerald-800 whitespace-nowrap font-mono">
                        Amount to Collect
                      </span>
                      <div className="flex items-center h-[42px] px-3 bg-emerald-50 border border-emerald-300 rounded-[10px]">
                        <span className="font-bold text-emerald-900 text-sm truncate font-mono">
                          Rs. {preCalculatedAmount.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-text-muted font-mono">
                        Amount (Rs)
                      </span>
                      <InputNumber
                        value={paymentAmount ? parseFloat(paymentAmount) : undefined}
                        onChange={(val) => setPaymentAmount(val?.toString() || "")}
                        className="rounded-[10px] h-[42px] text-base font-bold pt-0.5 w-full"
                        min={0}
                        placeholder="0.00"
                      />
                    </div>
                  )}

                  <div className="col-span-full">
                    <Button
                      type="primary"
                      icon={<IconPlus size={18} />}
                      onClick={handleAddPayment}
                      className="w-full rounded-[10px] font-bold text-xs uppercase tracking-wider !bg-brand hover:!bg-brand-hover text-white h-[42px] cursor-pointer font-mono"
                    >
                      ADD PAYMENT TENDER
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Summary Card (5 cols) */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="p-3.5 sm:p-5 rounded-2xl border border-card-border bg-surface shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-text-muted block mb-3 font-mono">
                    TRANSACTION SUMMARY
                  </span>
                  <div className="space-y-2.5">
                    <div className="flex justify-between text-xs text-text-sub font-medium">
                      <span className="uppercase tracking-wider font-mono">Subtotal:</span>
                      <span className="font-bold text-text-main font-mono">Rs. {itemsTotal.toLocaleString()}</span>
                    </div>
                    {totalDiscount > 0 && (
                      <div className="flex justify-between text-xs text-red-600 font-medium">
                        <span className="uppercase tracking-wider font-mono">Item Discount:</span>
                        <span className="font-bold font-mono">-Rs. {totalDiscount.toLocaleString()}</span>
                      </div>
                    )}
                    {promoDiscount > 0 && (
                      <div className="flex justify-between text-xs text-brand font-semibold">
                        <span className="uppercase tracking-wider font-mono">
                          Promotions ({promoEvaluation.winners.map((w) => w.name).join(", ")}):
                        </span>
                        <span className="font-bold font-mono">-Rs. {promoDiscount.toLocaleString()}</span>
                      </div>
                    )}
                    {customerFee > 0 && (
                      <div className="flex justify-between p-2 bg-emerald-50 border border-dashed border-emerald-200 rounded-lg text-xs text-emerald-800 font-bold">
                        <span className="uppercase tracking-wider font-mono">Customer Fee:</span>
                        <span className="font-mono">Rs. {customerFee.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs text-text-sub font-medium">
                      <span className="uppercase tracking-wider font-mono">Total Paid:</span>
                      <span className="font-bold text-text-main font-mono">Rs. {paymentsTotal.toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t-2 border-text-main">
                  <div className="flex justify-between items-baseline mb-1">
                    <span className="font-bold text-xs uppercase tracking-wider text-text-main font-mono">
                      {pendingDue > 0 ? "Due Amount:" : "Change Due:"}
                    </span>
                    <span
                      className={`font-extrabold text-2xl sm:text-3xl tracking-tight font-mono ${
                        pendingDue > 0 ? "text-red-600" : "text-brand"
                      }`}
                    >
                      Rs. {Math.abs(pendingDue).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[10px] font-semibold text-text-muted uppercase tracking-wider mt-1 font-mono">
                    {pendingDue > 0
                      ? "Additional payment required to complete"
                      : "Return change to customer upon completion"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 p-3.5 sm:p-5 border-t border-card-border bg-surface shrink-0">
        <Button
          onClick={handleClose}
          className="h-11 sm:h-12 px-6 rounded-[10px] font-bold text-xs uppercase tracking-wider text-text-sub hover:text-text-main hover:bg-panel border-border-strong w-full sm:w-auto"
        >
          {completedOrder ? "CLOSE" : "CANCEL"}
        </Button>
        {!completedOrder && (
          <Button
            type="primary"
            onClick={handlePlaceOrder}
            disabled={paymentsTotal < subtotal || loading}
            icon={desktopMode ? <IconPrinter size={18} /> : <IconCheck size={18} />}
            className="h-11 sm:h-12 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover disabled:!bg-panel disabled:!text-text-muted transition-colors w-full sm:w-auto font-mono"
          >
            COMPLETE ORDER
          </Button>
        )}
        {desktopMode && receiptMode === "physical" && invoiceUrl && (
          <Button
            type="primary"
            onClick={() => window.open(invoiceUrl, "_blank")}
            icon={<IconPrinter size={18} />}
            className="h-11 sm:h-12 px-8 rounded-[10px] font-bold text-xs uppercase tracking-widest text-white !bg-brand hover:!bg-brand-hover transition-colors w-full sm:w-auto font-mono"
          >
            OPEN PDF
          </Button>
        )}
      </div>
    </Modal>
  );
}
