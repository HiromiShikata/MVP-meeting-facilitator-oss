import { createRoot } from "react-dom/client";
import { AppRouter } from "./pages/app-shell";
import "./style.css";

createRoot(document.getElementById("root") as HTMLElement).render(
	<AppRouter />,
);
