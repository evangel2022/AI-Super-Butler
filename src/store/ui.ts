import { create } from 'zustand';
import type { DeviceId, InputMode } from '../domain/types';

export type SceneStatus = 'loading' | 'ready' | 'error';
export type PersonStatus = 'loading' | 'ready' | 'error';
export type HelpTab = 'quickstart' | 'diagnostics';

interface UiState {
  selectedDevice: DeviceId | null;
  cameraResetNonce: number;
  inputMode: InputMode;
  sceneStatus: SceneStatus;
  personStatus: PersonStatus;
  errorMessage: string | null;
  helpOpen: boolean;
  helpTab: HelpTab;
  selectDevice: (id: DeviceId) => void;
  closeDevice: () => void;
  resetCamera: () => void;
  setInputMode: (mode: InputMode) => void;
  setSceneStatus: (status: SceneStatus, error?: string | null) => void;
  setPersonStatus: (status: PersonStatus) => void;
  openHelp: (tab?: HelpTab) => void;
  closeHelp: () => void;
  setHelpTab: (tab: HelpTab) => void;
}

export const useUiStore = create<UiState>((set) => ({
  selectedDevice: null,
  cameraResetNonce: 0,
  inputMode: 'simulation',
  sceneStatus: 'loading',
  personStatus: 'loading',
  errorMessage: null,
  helpOpen: false,
  helpTab: 'quickstart',
  selectDevice: (id) => set({ selectedDevice: id }),
  closeDevice: () => set({ selectedDevice: null }),
  resetCamera: () => set((s) => ({ cameraResetNonce: s.cameraResetNonce + 1 })),
  setInputMode: (inputMode) => set({ inputMode }),
  setSceneStatus: (status, error = null) => set({ sceneStatus: status, errorMessage: error }),
  setPersonStatus: (status) => set({ personStatus: status }),
  openHelp: (tab) => set((s) => ({ helpOpen: true, helpTab: tab ?? s.helpTab })),
  closeHelp: () => set({ helpOpen: false }),
  setHelpTab: (helpTab) => set({ helpTab }),
}));

export function createControlEventId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
