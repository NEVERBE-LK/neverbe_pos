import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ConfigProvider, theme as antdThemeHelper } from "antd";
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ConfigProvider
        theme={{
          algorithm: antdThemeHelper.defaultAlgorithm,
          token: {
            colorPrimary: "#183d2b",
            colorPrimaryHover: "#112c1f",
            colorPrimaryActive: "#0d2217",
            colorSuccess: "#16a34a",
            colorError: "#dc2626",
            colorWarning: "#d97706",
            colorInfo: "#183d2b",
            colorTextBase: "#111210",
            colorBgLayout: "#f4f3ef",
            colorBgContainer: "#ffffff",
            colorBorder: "#e3dfd5",
            colorBorderSecondary: "#eae7df",
            controlOutline: "rgba(24, 61, 43, 0.14)",
            borderRadius: 10,
            fontFamily:
              '"Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          },
          components: {
            Button: {
              borderRadius: 10,
              fontWeight: 600,
              controlHeight: 44,
            },
            Input: {
              borderRadius: 10,
              controlHeight: 44,
              activeBorderColor: "#183d2b",
              hoverBorderColor: "#757268",
            },
            InputNumber: {
              borderRadius: 10,
              controlHeight: 44,
              activeBorderColor: "#183d2b",
              hoverBorderColor: "#757268",
            },
            Select: {
              borderRadius: 10,
              controlHeight: 44,
              activeBorderColor: "#183d2b",
              hoverBorderColor: "#757268",
              optionSelectedBg: "#efece4",
              optionSelectedColor: "#183d2b",
            },
            Modal: {
              borderRadiusLG: 16,
            },
            Card: {
              borderRadiusLG: 14,
            },
            Table: {
              borderRadius: 12,
              headerBg: "#f7f6f2",
              headerColor: "#525049",
              rowHoverBg: "#efece4",
              borderColor: "#e3dfd5",
            },
            Pagination: {
              itemActiveBg: "#183d2b",
            },
            Segmented: {
              itemSelectedBg: "#183d2b",
              itemSelectedColor: "#ffffff",
              trackBg: "#eae7df",
            },
          },
        }}
      >
        <App />
      </ConfigProvider>
    </BrowserRouter>
  </StrictMode>,
);
