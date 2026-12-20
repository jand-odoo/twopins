// A sheet can open pages inside itself (Where? → Drop a pin). It tells the app how deep it is,
// so the phone's back gesture steps back through them before it closes the sheet.
import { createContext } from 'react';

export type SheetLayers = (depth: number, back?: () => void) => void;
export const SheetLayers = createContext<SheetLayers>(() => {});
