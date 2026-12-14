/**
 * MINPOP Office for Muse — MV3 content script (esbuild entry).
 *
 * Runs on https://muse.ai/* at document_idle. It does NOT depend on any
 * muse.ai class names or DOM structure (those could not be inspected —
 * Muse's cloud browsers block muse.ai): the office lives in a fixed
 * overlay host of its own, and the page only gets a right margin so the
 * chat is not covered. If the margin trick does not fit the real page,
 * the panel is still usable as a floating overlay and collapses to a rail.
 *
 * Debug mode: open muse.ai with ?minpop-debug=1 and the script logs the
 * page's top-level landmarks (tag / id / class / role / data-testid) to
 * the console, so the user can paste them back for fine-tuning.
 */

import { mountMinpopPanel } from "./entry";

const HOST_ID = "minpop-office-host";
const PANEL_WIDTH = 380;
const RAIL_WIDTH = 48;
const DEBUG_FLAG = "minpop-debug";

declare global {
  interface Window {
    __MINPOP_OFFICE__?: {
      version: string;
      host: HTMLElement | null;
      mounted: boolean;
    };
  }
}

function log(...args: unknown[]): void {
  // eslint-disable-next-line no-console
  console.info("[minpop]", ...args);
}

type Landmark = {
  tag: string;
  id: string;
  class: string;
  role: string;
  testid: string;
  label: string;
};

function describeElement(el: Element): Landmark {
  const cls = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  return {
    tag: el.tagName.toLowerCase(),
    id: el.id || "",
    class: cls.slice(0, 3).join(" "),
    role: el.getAttribute("role") || "",
    testid: el.getAttribute("data-testid") || "",
    label: (el.getAttribute("aria-label") || "").slice(0, 40),
  };
}

function logLandmarks(): void {
  const body = document.body;
  if (!body) return;
  const rows: Landmark[] = [];
  const walk = (el: Element, depth: number) => {
    if (depth > 2) return;
    rows.push(describeElement(el));
    if (depth < 2) {
      for (const child of Array.from(el.children).slice(0, 12)) {
        walk(child, depth + 1);
      }
    }
  };
  for (const child of Array.from(body.children)) walk(child, 0);
  log("page landmarks (paste this back for fine-tuning):");
  // eslint-disable-next-line no-console
  console.table(rows);
  log("landmarks JSON:", JSON.stringify(rows));
}

function expectedMargin(host: HTMLElement): string {
  return host.classList.contains("minpop-collapsed")
    ? `${RAIL_WIDTH}px`
    : `${PANEL_WIDTH}px`;
}

function syncMargin(host: HTMLElement): void {
  const root = document.documentElement;
  const want = expectedMargin(host);
  if (root.style.marginRight !== want) {
    root.style.marginRight = want;
  }
}

function main(): void {
  if (window.__MINPOP_OFFICE__?.mounted) return;
  if (document.getElementById(HOST_ID)) return;

  const params = new URLSearchParams(window.location.search);
  const debug = params.has(DEBUG_FLAG);

  const host = document.createElement("div");
  host.id = HOST_ID;
  (document.body || document.documentElement).appendChild(host);

  const unmount = mountMinpopPanel(host);
  window.__MINPOP_OFFICE__ = { version: "0.1.0", host, mounted: true };

  // Reserve space for the panel so the chat is not covered. The panel
  // width changes when it collapses; watch the host and re-sync.
  syncMargin(host);
  const ro = new ResizeObserver(() => syncMargin(host));
  ro.observe(host);

  // SPAs sometimes rewrite the root style; re-apply our margin if the
  // app clears it. The guard inside syncMargin prevents loops.
  const mo = new MutationObserver(() => syncMargin(host));
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style"],
  });

  window.addEventListener("beforeunload", () => {
    ro.disconnect();
    mo.disconnect();
    unmount();
  });

  log(
    `office mounted (panel ${PANEL_WIDTH}px, rail ${RAIL_WIDTH}px). ` +
      `Collapse with the ❯ button in the panel header.`,
  );
  if (debug) {
    log("debug mode on (?minpop-debug=1)");
    // Let the app finish its first render before snapshotting landmarks.
    window.setTimeout(logLandmarks, 1500);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", main, { once: true });
} else {
  main();
}
