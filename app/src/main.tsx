import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./components/App";
import { Bandmate } from "./bandmate/Bandmate";
import { BandmateContext } from "./bandmate/context";
import "./styles/app.css";

const bandmate = new Bandmate();

import.meta.hot?.dispose(() => bandmate.dispose());

void bandmate.init().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <BandmateContext.Provider value={bandmate}>
        <App />
      </BandmateContext.Provider>
    </StrictMode>,
  );
});
