import { createRoot } from "react-dom/client";
import { HeroUIProvider } from "@heroui/react";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/jetbrains-mono/400.css";
import "./style.css";
import { App } from "./App";

// Remotion owns a native AudioContext; StrictMode double mounting races suspend/close in WebKit.
createRoot(document.getElementById("root")!).render(
  <HeroUIProvider>
    <App />
  </HeroUIProvider>,
);
