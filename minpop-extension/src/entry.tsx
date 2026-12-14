/**
 * MINPOP Office for Muse — panel entry.
 *
 * Mounts the live MINPOP 3D office (OfficeScene, copied verbatim from
 * hermes-office except the MonitorScreen CODE_LINES cosmetic swap) inside
 * a shadow-DOM side panel. The scene takes NO live data: it runs on the
 * idle stubs from the bundle analysis — status IDLE, no workers, both
 * links stubbed "connected", no tool, turnSeq 0. It never fetches, never
 * opens a socket, never reads a token. (v1: no Muse-response detection,
 * so Popi stays in her autonomous idle behaviour; turn celebration and
 * the speech bubble are follow-ups.)
 *
 * The <Canvas> props are copied verbatim from hermes-office page.tsx:
 * shadows, dpr [1,2], ACESFilmicToneMapping @ 1.2, camera [5,4,6] fov 50.
 */

import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import {
  OfficeScene,
  type OfficeSceneCameraControls,
} from "@/components/office/OfficeScene";
import type { VisorMode } from "@/lib/popi-behavior";

/* ------------------------------------------------------------------ */
/* MINPOP tokens (hermes-office globals.css + scene palette)          */
/* ------------------------------------------------------------------ */
const T = {
  bg: "#09090b",
  panel: "#101013",
  border: "#27272a",
  fg: "#ededed",
  dim: "#a1a1aa",
  faint: "#71717a",
  cyan: "#22d3ee",
  cyanSoft: "#67e8f9",
  emerald: "#bbf7d0",
};

const PANEL_CSS = `
:host {
  all: initial;
  display: block;
  position: fixed;
  top: 0;
  right: 0;
  height: 100vh;
  width: 380px;
  z-index: 2147483000;
  font-family: "Geist Sans", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  color: ${T.fg};
}
:host(.minpop-collapsed) { width: 48px; }
#minpop-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: ${T.bg};
  border-left: 1px solid ${T.border};
  box-sizing: border-box;
  overflow: hidden;
}
.minpop-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: ${T.panel};
  border-bottom: 1px solid ${T.border};
  flex: 0 0 auto;
  user-select: none;
}
.minpop-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: ${T.emerald};
  box-shadow: 0 0 8px ${T.emerald};
  flex: 0 0 auto;
}
.minpop-title {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: ${T.fg};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.minpop-title span { color: ${T.cyan}; }
.minpop-spacer { flex: 1 1 auto; }
.minpop-btn {
  appearance: none;
  border: 1px solid ${T.border};
  background: transparent;
  color: ${T.dim};
  border-radius: 6px;
  font-size: 11px;
  line-height: 1;
  padding: 5px 7px;
  cursor: pointer;
  font-family: inherit;
}
.minpop-btn:hover { color: ${T.fg}; border-color: ${T.faint}; }
.minpop-btn[aria-pressed="true"] {
  color: ${T.cyanSoft};
  border-color: rgba(34, 211, 238, 0.6);
  background: rgba(34, 211, 238, 0.12);
}
.minpop-canvas {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  background: ${T.bg};
}
.minpop-canvas canvas { display: block; touch-action: none; }
.minpop-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  background: ${T.panel};
  border-top: 1px solid ${T.border};
  font-size: 10px;
  color: ${T.faint};
  letter-spacing: 0.04em;
}
.minpop-footer .ok { color: ${T.emerald}; }
.minpop-rail {
  display: none;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding-top: 12px;
  width: 100%;
  height: 100%;
  background: ${T.bg};
  border-left: 1px solid ${T.border};
  box-sizing: border-box;
}
:host(.minpop-collapsed) #minpop-root { display: none; }
:host(.minpop-collapsed) .minpop-rail { display: flex; }
.minpop-rail .minpop-btn { padding: 8px 6px; writing-mode: vertical-rl; letter-spacing: 0.2em; }
`;

/* ------------------------------------------------------------------ */
/* Panel                                                              */
/* ------------------------------------------------------------------ */

function OfficePanel({ host }: { host: HTMLElement }) {
  const [collapsed, setCollapsed] = useState(false);
  const [visorMode, setVisorMode] = useState<VisorMode>("auto");
  const controlsRef = useRef<OfficeSceneCameraControls | null>(null);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    host.classList.toggle("minpop-collapsed", next);
  };

  return (
    <>
      <div id="minpop-root">
        <div className="minpop-header">
          <span className="minpop-dot" />
          <span className="minpop-title">
            MINPOP <span>OFFICE</span>
          </span>
          <span className="minpop-spacer" />
          <button
            type="button"
            className="minpop-btn"
            title="Toggle Popi's terminal visor effect"
            aria-pressed={visorMode === "auto"}
            onClick={() =>
              setVisorMode((m) => (m === "auto" ? "off" : "auto"))
            }
          >
            visor
          </button>
          <button
            type="button"
            className="minpop-btn"
            title="Collapse panel to a rail"
            onClick={toggleCollapse}
          >
            ❯
          </button>
        </div>

        <div className="minpop-canvas">
          <Canvas
            shadows
            dpr={[1, 2]}
            gl={{
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.2,
            }}
            camera={{ position: [5, 4, 6], fov: 50 }}
          >
            <OfficeScene
              status="IDLE"
              workers={[]}
              sseConnected={true}
              gatewayConnected={true}
              connectionError={null}
              tool={null}
              command={null}
              turnSeq={0}
              visorMode={visorMode}
              cameraControlsRef={controlsRef}
            />
          </Canvas>
        </div>

        <div className="minpop-footer">
          <span className="ok">●</span>
          <span>Popi · idle · no gateway</span>
          <span className="minpop-spacer" />
          <button
            type="button"
            className="minpop-btn"
            title="Zoom in"
            onClick={() => controlsRef.current?.zoomIn()}
          >
            +
          </button>
          <button
            type="button"
            className="minpop-btn"
            title="Zoom out"
            onClick={() => controlsRef.current?.zoomOut()}
          >
            −
          </button>
          <button
            type="button"
            className="minpop-btn"
            title="Reset camera"
            onClick={() => controlsRef.current?.resetView()}
          >
            reset
          </button>
        </div>
      </div>

      <div className="minpop-rail">
        <span className="minpop-dot" />
        <button
          type="button"
          className="minpop-btn"
          title="Expand MINPOP Office panel"
          onClick={toggleCollapse}
        >
          OFFICE
        </button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mount                                                              */
/* ------------------------------------------------------------------ */

/**
 * Mounts the panel into `host` (a plain div owned by the content script)
 * via an open shadow root, so the extension's styles never leak into
 * muse.ai and vice versa. Returns an unmount function.
 */
export function mountMinpopPanel(host: HTMLElement): () => void {
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = PANEL_CSS;
  shadow.appendChild(style);
  const mountPoint = document.createElement("div");
  shadow.appendChild(mountPoint);
  const root = createRoot(mountPoint);
  root.render(<OfficePanel host={host} />);
  return () => {
    // Defer unmount a tick so React can flush cleanly.
    queueMicrotask(() => root.unmount());
  };
}
