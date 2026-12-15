import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import POSPage from "./pages/POSPage";
import DesktopTitlebar from "./components/DesktopTitlebar";
import { isTauriApp } from "./lib/printer";

function App() {
  const desktop = isTauriApp();

  return (
    <div className="flex flex-col min-h-dvh w-full bg-canvas">
      <DesktopTitlebar />
      <Toaster
        position="top-right"
        containerStyle={{ top: desktop ? 46 : 16 }}
      />
      <div className="flex-1 min-h-0 flex flex-col">
        <Routes>
          <Route path="/" element={<Navigate to="/pos" replace />} />
          <Route path="/pos" element={<POSPage />} />
        </Routes>
      </div>
    </div>
  );
}

export default App;
