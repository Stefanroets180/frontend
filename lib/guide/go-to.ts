/**
 * "Take me there" of the app guide (OPEN-ITEMS 97): after the page has changed, the right part of it comes into view.
 * A part is named by its panel (phone: the panel may be closed) and by the heading or button as the user reads it.
 */

export interface GuideTarget {
  /** panelId of a DashboardCollapsiblePanel that has to be open */
  panel?: string;
  /** The text of a heading or button on the page ("Real…" = begins with Real). More than one: the first that is there. */
  find?: string[];
}

export const OPEN_PANEL = "guide-open-panel";
export const OPEN_BELL = "guide-open-bell";
export const OPEN_GUIDE = "guide-open";

const LOOK_EVERY_MS = 250;
const GIVE_UP_AFTER_MS = 12_000;
/** So long the first text is preferred, then the next one is good too */
const PREFER_FIRST_MS = 3_500;

let waitingPanel: string | null = null;
let looking: ReturnType<typeof setInterval> | undefined;

/** A panel asks this when it appears: was I asked for, just before the page changed? */
export function takeWaitingPanel(panelId: string): boolean {
  if (waitingPanel !== panelId) return false;
  waitingPanel = null;
  return true;
}

const isVisible = (element: HTMLElement) => element.getClientRects().length > 0;

function findByText(text: string): HTMLElement | undefined {
  return [
    ...document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, main h4, main p, main label, main button, main a, main [data-slot=card-title]"),
  ].find((element) => {
    const shown = element.textContent?.trim() ?? "";
    return (text.endsWith("…") ? shown.startsWith(text.slice(0, -1)) : shown === text) && isVisible(element);
  });
}

function show(element: HTMLElement) {
  element.style.scrollMarginTop = "96px";
  element.scrollIntoView({ behavior: "smooth", block: "start" });
  element.animate?.(
    [
      { outline: "3px solid rgb(37 99 235)", outlineOffset: "6px" },
      { outline: "3px solid rgb(37 99 235 / 0)", outlineOffset: "6px" },
    ],
    { duration: 3000, easing: "ease-in" },
  );
}

export function goToGuideTarget(href: string, target?: GuideTarget) {
  clearInterval(looking);
  waitingPanel = target?.panel ?? null;
  if (target?.panel) window.dispatchEvent(new CustomEvent(OPEN_PANEL, { detail: target.panel }));
  const texts = target?.find ?? [];
  if (texts.length === 0) return;

  const path = href.split(/[?#]/)[0];
  const start = Date.now();
  let arrived = false;
  looking = setInterval(() => {
    const waited = Date.now() - start;
    const here = window.location.pathname === path;
    // Gone to another page in the meantime, or this part is not on the page: then nothing happens
    if ((arrived && !here) || waited > GIVE_UP_AFTER_MS) return clearInterval(looking);
    if (!here) return;
    arrived = true;
    const wanted = waited < PREFER_FIRST_MS ? texts.slice(0, 1) : texts;
    const element = wanted.map(findByText).find(Boolean);
    if (!element) return;
    clearInterval(looking);
    show(element);
    // The page may still be loading above it
    setTimeout(() => isVisible(element) && show(element), 1200);
  }, LOOK_EVERY_MS);
}

/** Opens the guide itself at one question ("How does this work?" on a page) */
export function openGuide(topic: string, item?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_GUIDE, { detail: { topic, item } }));
}

/** Opens Alerts & Reminders in the top bar */
export function openBell(tab?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_BELL, { detail: tab }));
}
