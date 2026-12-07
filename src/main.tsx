import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ConfigProvider } from "antd";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ConfigProvider
        theme={{
          token: {
            colorPrimary: "#183d2b",
            colorPrimaryHover: "#112c1f",
            colorPrimaryActive: "#0d2217",
            colorSuccess: "#16a34a",
            colorError: "#dc2626",
            colorWarning: "#d97706",
            colorTextBase: "#111210",
            colorBgLayout: "#f4f3ef",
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
            },
            Select: {
              borderRadius: 10,
              controlHeight: 44,
            },
            Modal: {
              borderRadiusLG: 16,
            },
            Card: {
              borderRadiusLG: 14,
            },
            Table: {
              borderRadius: 12,
            },
          },
        }}
      >
        <App />
      </ConfigProvider>
    </BrowserRouter>
  </StrictMode>,
);
