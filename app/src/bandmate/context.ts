import { createContext, useContext } from "react";
import type { Bandmate } from "./Bandmate";

export const BandmateContext = createContext<Bandmate | null>(null);

export function useBandmate(): Bandmate {
  const b = useContext(BandmateContext);
  if (!b) throw new Error("useBandmate must be used inside <BandmateContext.Provider>");
  return b;
}
