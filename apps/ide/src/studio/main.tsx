import { createRoot } from "react-dom/client";
import { Studio } from "./Studio";
import "./theme.css";
import "./studio.css";
import "./panels.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Studio />);
