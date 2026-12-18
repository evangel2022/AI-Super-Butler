export interface VisualState {
  mainLight: number;
  floorLight: number;
  tvLight: number;
  mainGlow: number;
  floorGlow: number;
  envIntensity: number;
  sunIntensity: number;
  tvEnabled: boolean;
  tvBrightness: number;
  tvContent: number;
  curtainLeftScale: number;
  curtainRightScale: number;
}

/** Live 3D values sampled from the render loop; used by automated evidence. */
export const visualDebug: VisualState = {
  mainLight: 0,
  floorLight: 0,
  tvLight: 0,
  mainGlow: 0,
  floorGlow: 0,
  envIntensity: 0,
  sunIntensity: 0,
  tvEnabled: false,
  tvBrightness: 0,
  tvContent: 1,
  curtainLeftScale: 1,
  curtainRightScale: 1,
};
