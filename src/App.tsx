import { useEffect } from 'react';
import { installDebugBridge } from './debug';
import { useButlerStore } from './domain/store';
import { SceneCanvas } from './scene/SceneCanvas';
import { useUiStore } from './store/ui';
import { AssistantPanel } from './ui/AssistantPanel';
import { BrandHeader } from './ui/BrandHeader';
import { LoadingOverlay, PersonErrorNotice, SceneErrorOverlay } from './ui/Overlays';
import { ModeDock } from './ui/ModeDock';
import { InputSourceSwitch } from './ui/InputSourceSwitch';
import { HelpPanel } from './ui/HelpPanel';
import { SimulationDock } from './ui/SimulationDock';
import { TopToolbar } from './ui/TopToolbar';
import { VisionDock } from './ui/VisionDock';
import { Icon } from './ui/icons';
import { SceneErrorBoundary } from './scene/SceneErrorBoundary';

export default function App() {
  const ambient = useButlerStore((s) => s.ambient);
  const autoEnabled = useButlerStore((s) => s.autoEnabled);
  const inputMode = useUiStore((s) => s.inputMode);
  const isVideo = inputMode === 'video';
  const sceneStatus = useUiStore((s) => s.sceneStatus);
  const personStatus = useUiStore((s) => s.personStatus);
  const cleanView =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('view') === 'clean';

  useEffect(() => installDebugBridge(), []);

  return (
    <div
      className="app"
      data-view={cleanView ? 'clean' : 'full'}
      data-theme={ambient}
      data-auto={autoEnabled ? 'true' : 'false'}
      data-input-mode={inputMode}
      data-scene-ready={sceneStatus === 'ready' ? 'true' : 'false'}
      data-person-ready={personStatus === 'ready' ? 'true' : 'false'}
      data-scene-error={sceneStatus === 'error' ? 'true' : 'false'}
    >
      <div className="scene-shell">
        <SceneCanvas />
        <div className="scene-vignette" aria-hidden="true" />
        <div className="scene-grain" aria-hidden="true" />
      </div>

      <div className="ui-layer">
        <header className="ui-top-left">
          <BrandHeader />
        </header>
        <div className="ui-top-center">
          <TopToolbar />
        </div>
        <aside className="ui-top-right">
          <AssistantPanel />
        </aside>
        <section className="ui-bottom-left">
          <InputSourceSwitch />
          {isVideo ? (
            <SceneErrorBoundary
              fallback={
                <section className="vision-dock glass" data-testid="vision-panel-error" role="alert">
                  <strong>视频面板出现异常</strong>
                  <span>请切回“模拟”输入后重新进入本地视频；G1 与 3D 状态不受影响。</span>
                </section>
              }
            >
              <VisionDock />
            </SceneErrorBoundary>
          ) : (
            <SimulationDock />
          )}
        </section>
        <nav className="ui-bottom-center">
          <ModeDock />
        </nav>
        <div className="ui-bottom-right" aria-hidden="true">
          <div className="scene-signature">
            <span className="signature-index">01</span>
            <div>
              <div className="signature-title">THE LIVING ROOM</div>
              <div className="signature-sub">
                {isVideo ? 'REAL-TIME 3D · LOCAL VIDEO INPUT' : 'REAL-TIME 3D · LOCAL SIMULATION'}
              </div>
            </div>
          </div>
        </div>
        <PersonErrorNotice />
      </div>

      <LoadingOverlay />
      <SceneErrorOverlay />
      <HelpPanel />

      <div className="sr-only" aria-live="polite">
        <Icon name="info" size={1} />
        {isVideo
          ? 'AI Super Butler 智能客厅；当前为本地视频输入模式，视频仅在本机浏览器处理，不上传、不保存帧。'
          : 'AI Super Butler G1 智能客厅模拟；所有人物与感知数据均为模拟。'}
      </div>
    </div>
  );
}
