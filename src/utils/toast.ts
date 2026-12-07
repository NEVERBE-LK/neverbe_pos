import toast from "react-hot-toast";

const baseStyle = {
  border: "1px solid #e3dfd5",
  padding: "12px 16px",
  color: "#111210",
  background: "#ffffff",
  borderRadius: "10px",
  fontWeight: "600",
  fontSize: "0.80rem",
  fontFamily: '"Instrument Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  boxShadow: "0 12px 24px -6px rgba(17, 18, 16, 0.14)",
  letterSpacing: "0.01em",
};

export const showNotification = (
  message: string,
  severity: "success" | "error" | "warning" | "info" = "success"
) => {
  switch (severity) {
    case "success":
      toast.success(message, {
        style: { ...baseStyle, borderLeft: "4px solid #183d2b" },
        iconTheme: { primary: "#183d2b", secondary: "#ffffff" },
      });
      break;
    case "error":
      toast.error(message, {
        style: { ...baseStyle, borderLeft: "4px solid #dc2626" },
        iconTheme: { primary: "#dc2626", secondary: "#ffffff" },
      });
      break;
    case "warning":
      toast(message, {
        icon: "⚠️",
        style: { ...baseStyle, borderLeft: "4px solid #d97706" },
      });
      break;
    case "info":
      toast(message, {
        icon: "ℹ️",
        style: { ...baseStyle, borderLeft: "4px solid #183d2b" },
      });
      break;
    default:
      toast(message, { style: baseStyle });
  }
};

export { toast };
