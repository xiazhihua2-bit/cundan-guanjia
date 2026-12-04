import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import App from "./App";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./local/app.css";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider
      theme={{
        primaryColor: "teal",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        defaultRadius: "md",
      }}
    >
      <Notifications position="top-center" />
      <App />
    </MantineProvider>
  </StrictMode>,
);
