import React, { useState, useEffect } from "react";
import {
  Modal,
  Input,
  Button,
  Table,
  Tag,
  Form,
  InputNumber,
  Select,
  Upload,
  Typography,
  Row,
  Col,
  DatePicker,
} from "antd";
import {
  IconX,
  IconPlus,
  IconFileUpload,
  IconCash,
  IconReceipt,
} from "@tabler/icons-react";
import api from "@/lib/api";
import { usePOS } from "../context/POSContext";
import toast from "react-hot-toast";
import dayjs from "dayjs";

const { Text } = Typography;

interface POSPettyCashDialogProps {
  open: boolean;
  onClose: () => void;
}

export default function POSPettyCashDialog({ open, onClose }: POSPettyCashDialogProps) {
  const { selectedStockId } = usePOS();
  const [form] = Form.useForm();
  const typeValue = Form.useWatch("type", form);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<{ id: string; label: string }[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [fileList, setFileList] = useState<any[]>([]);

  useEffect(() => {
    if (open) {
      fetchExpenses();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedStockId]);

  useEffect(() => {
    if (open && typeValue) {
      fetchCategories(typeValue);
    }
  }, [open, typeValue]);

  const fetchCategories = async (type: "expense" | "income" = "expense") => {
    try {
      const { data } = await api.get(`/api/v1/pos/petty-cash/categories?type=${type}`);
      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to fetch categories:", error);
    }
  };

  const fetchExpenses = async () => {
    if (!selectedStockId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/api/v1/pos/petty-cash?stockId=${selectedStockId}`);
      setExpenses(data.data || []);
    } catch (error) {
      console.error("Failed to fetch expenses:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = async (values: any) => {
    if (!selectedStockId) {
      toast.error("Please select a stock location first");
      return;
    }
    setLoading(true);
    try {
      const formData = new FormData();
      const pettyCashData: any = {
        ...values,
        stockId: selectedStockId,
        date: values.date ? values.date.toISOString() : dayjs().toISOString(),
      };

      formData.append("data", JSON.stringify(pettyCashData));

      if (fileList.length > 0 && fileList[0].originFileObj) {
        formData.append("attachment", fileList[0].originFileObj);
      }

      await api.post("/api/v1/pos/petty-cash", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      toast.success("Transaction submitted successfully");
      form.resetFields();
      setFileList([]);
      fetchExpenses();
    } catch (error) {
      console.error("Failed to add petty cash transaction:", error);
      toast.error("Failed to add petty cash transaction");
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      title: "Transaction Details",
      key: "details",
      render: (_: any, record: any) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Tag
              color={record.type === "expense" ? "red" : "green"}
              className="text-[10px] font-black px-1.5 py-0 border-none rounded uppercase"
            >
              {record.type}
            </Tag>
            <Text className="font-bold text-text-main leading-tight">
              {record.note || "No details provided"}
            </Text>
          </div>
          <Text className="text-[10px] text-text-muted font-bold uppercase tracking-wider font-mono">
            {record.category} • {record.paymentMethod?.toUpperCase() || "CASH"} •{" "}
            {new Date(record.date).toLocaleDateString()}
          </Text>
        </div>
      ),
    },
    {
      title: "Amount",
      dataIndex: "amount",
      key: "amount",
      align: "right" as const,
      render: (amount: number) => (
        <Text className="font-bold text-text-main tracking-tight whitespace-nowrap font-mono">
          Rs. {Number(amount || 0).toLocaleString()}
        </Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      align: "center" as const,
      render: (status: string) => {
        const color =
          status === "APPROVED" ? "green" : status === "REJECTED" ? "red" : "orange";
        return (
          <Tag
            color={color}
            className="rounded-full px-3 py-0.5 border-none font-bold text-[10px] uppercase tracking-widest font-mono"
          >
            {status}
          </Tag>
        );
      },
    },
  ];

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width="min(1180px, calc(100vw - 16px))"
      footer={null}
      centered
      closeIcon={null}
      title={null}
      styles={{ body: { padding: 0 } }}
      className="pos-modal"
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-3 px-4 py-4 sm:px-6 sm:py-5 border-b border-[#252925] bg-ink text-[#f7f6f2]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 bg-ink-surface border border-[#2c312c] rounded-[10px] flex items-center justify-center text-[#f7f6f2] shrink-0">
            <IconCash size={20} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-[#b5b2a8] font-mono truncate">
              CASH MANAGEMENT
            </span>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#f7f6f2] leading-tight m-0 truncate font-display">
              Petty Cash &amp; Expense Control
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close petty cash"
          className="flex items-center justify-center w-8 h-8 rounded-full text-[#b5b2a8] hover:text-white hover:bg-ink-surface transition-colors cursor-pointer shrink-0 border-none bg-transparent"
        >
          <IconX size={20} />
        </button>
      </div>

      {/* Body */}
      <div className="p-3.5 sm:p-6 max-h-[80dvh] min-h-0 lg:min-h-[480px] overflow-y-auto bg-card">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Form Section (Left, 5 cols) */}
          <div className="lg:col-span-5 space-y-3.5 sm:space-y-4">
            <div className="bg-surface p-3.5 sm:p-5 rounded-2xl border border-card-border shadow-xs">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-text-sub mb-3.5 border-b border-card-border pb-2 flex items-center gap-2 font-mono">
                <IconPlus size={14} /> New Expense Transaction
              </h3>
              <Form
                form={form}
                layout="vertical"
                onFinish={handleFinish}
                requiredMark={false}
                initialValues={{ type: "expense", paymentMethod: "cash", date: dayjs() }}
              >
                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item name="date" label="Date" rules={[{ required: true, message: "Required" }]}>
                      <DatePicker
                        className="w-full"
                        size="large"
                        format="YYYY-MM-DD"
                        disabledDate={(current) =>
                          !!(
                            current &&
                            (current.month() !== dayjs().month() || current.year() !== dayjs().year())
                          )
                        }
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="type" label="Type" rules={[{ required: true }]}>
                      <Select size="large">
                        <Select.Option value="expense">EXPENSE</Select.Option>
                        <Select.Option value="income">INCOME</Select.Option>
                      </Select>
                    </Form.Item>
                  </Col>
                </Row>

                <Row gutter={12}>
                  <Col xs={24} sm={12}>
                    <Form.Item name="amount" label="Amount (LKR)" rules={[{ required: true, message: "Required" }]}>
                      <InputNumber
                        className="w-full"
                        style={{ width: "100%" }}
                        min={1}
                        size="large"
                        placeholder="0.00"
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="paymentMethod" label="Payment Method" rules={[{ required: true }]}>
                      <Select size="large">
                        <Select.Option value="cash">CASH</Select.Option>
                        <Select.Option value="card">CARD / ONLINE</Select.Option>
                        <Select.Option value="transfer">BANK TRANSFER</Select.Option>
                      </Select>
                    </Form.Item>
                  </Col>
                </Row>

                <Form.Item name="category" label="Category" rules={[{ required: true, message: "Required" }]}>
                  <Select placeholder="Select Category" size="large">
                    {categories.map((cat) => (
                      <Select.Option key={cat.id} value={cat.label}>
                        {cat.label}
                      </Select.Option>
                    ))}
                  </Select>
                </Form.Item>

                <Form.Item name="note" label="Note / Description" rules={[{ required: true, message: "Required" }]}>
                  <Input.TextArea rows={2} placeholder="Enter details..." size="large" />
                </Form.Item>

                <Form.Item label="Attachment (Optional)">
                  <Upload
                    beforeUpload={() => false}
                    fileList={fileList}
                    onChange={({ fileList }) => setFileList(fileList.slice(-1))}
                    maxCount={1}
                  >
                    <Button
                      icon={<IconFileUpload size={18} />}
                      className="w-full h-10 rounded-[10px] border-dashed border-border-strong hover:border-brand hover:text-brand transition-colors"
                    >
                      Select Receipt / File
                    </Button>
                  </Upload>
                </Form.Item>

                <Form.Item className="mb-0 mt-4">
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={loading}
                    className="w-full h-11 !bg-brand hover:!bg-brand-hover border-none rounded-[10px] font-bold text-xs uppercase tracking-widest text-white flex items-center justify-center gap-2 transition-colors font-mono"
                    icon={<IconPlus size={18} />}
                  >
                    Save Transaction
                  </Button>
                </Form.Item>
              </Form>
            </div>

            <div className="p-3 sm:p-3.5 bg-surface border border-card-border rounded-2xl text-[11px] text-text-sub font-medium leading-relaxed">
              Note: Recent transactions update monthly reports. Ensure receipts are attached for verification.
            </div>
          </div>

          {/* List Section (Right, 7 cols) */}
          <div className="lg:col-span-7 space-y-3 min-w-0">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <IconReceipt size={16} className="text-text-muted" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-text-main font-mono m-0">
                  Transaction History
                </h3>
              </div>
              <Tag color="green" className="rounded-full px-2.5 py-0.5 border-none font-bold text-[10px] font-mono m-0">
                {expenses.length} Total
              </Tag>
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block bg-card border border-card-border rounded-2xl overflow-hidden shadow-xs">
              <Table
                dataSource={expenses}
                columns={columns}
                rowKey="id"
                loading={loading}
                pagination={{ pageSize: 7, showSizeChanger: false, position: ["bottomRight"] }}
                size="small"
                scroll={{ x: 520 }}
                className="pos-table"
                locale={{
                  emptyText: (
                    <div className="py-12 flex flex-col items-center justify-center text-text-muted">
                      <IconReceipt size={48} stroke={1} />
                      <p className="mt-2 text-sm font-bold uppercase tracking-widest font-mono">
                        No Transactions Found
                      </p>
                    </div>
                  ),
                }}
              />
            </div>

            {/* Mobile Transaction Cards (< md) */}
            <div className="md:hidden space-y-2.5">
              {expenses.length === 0 ? (
                <div className="bg-card border border-card-border rounded-2xl py-10 px-4 flex flex-col items-center justify-center text-text-muted text-center">
                  <IconReceipt size={40} stroke={1.2} className="text-border-strong" />
                  <p className="mt-2 text-xs font-bold uppercase tracking-widest m-0 font-mono">
                    No Transactions Found
                  </p>
                </div>
              ) : (
                expenses.map((record: any) => {
                  const statusColor =
                    record.status === "APPROVED"
                      ? "green"
                      : record.status === "REJECTED"
                        ? "red"
                        : "orange";
                  return (
                    <div
                      key={record.id}
                      className="bg-card border border-card-border rounded-2xl p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Tag
                            color={record.type === "expense" ? "red" : "green"}
                            className="text-[10px] font-bold px-1.5 py-0 border-none rounded uppercase m-0 font-mono"
                          >
                            {record.type}
                          </Tag>
                          <Tag
                            color={statusColor}
                            className="rounded-full px-2 py-0 border-none font-bold text-[10px] uppercase m-0 font-mono"
                          >
                            {record.status}
                          </Tag>
                        </div>
                        <span className="font-mono font-bold text-sm text-text-main">
                          Rs. {Number(record.amount || 0).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-text-main m-0 break-words">
                        {record.note || "No details provided"}
                      </p>
                      <p className="text-[10px] text-text-muted font-bold uppercase tracking-wider m-0 font-mono">
                        {record.category} • {record.paymentMethod?.toUpperCase() || "CASH"} •{" "}
                        {new Date(record.date).toLocaleDateString()}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
