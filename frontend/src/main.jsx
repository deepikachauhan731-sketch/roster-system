import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Fonts project ke andar hi hain (internet na ho tab bhi wahi dikhenge)
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/hanken-grotesk";
import App from "./App.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
