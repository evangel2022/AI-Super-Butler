export interface PersonRuntimeDebug {
  clip: string;
  phase: string;
  node: string;
  position: [number, number, number];
  visible: boolean;
}

export const personRuntimeDebug: PersonRuntimeDebug = {
  clip: 'Idle',
  phase: 'idle',
  node: 'WINDOW',
  position: [2, 0, 0.35],
  visible: true,
};
