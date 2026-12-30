// Keeps an installed app (PWA) on the newest deployment.
// Phones resume an installed app where it was left instead of loading it again, so a new deployment is only
// noticed if the app asks for it: on start, whenever it comes back to the screen, when it goes online, and every
// 15 minutes it compares its build id with version.json on the server. When they differ it reloads by itself if
// the user has just reopened it, otherwise it offers a Reload button.
declare const __BUILD_ID__: string;
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

const served = () => 'serviceWorker' in navigator && location.protocol.startsWith('http');

let started = false;

export function startUpdates(onUpdate: (build: string) => void): void {
  if (!served() || started) return;
  started = true;
  let reg: ServiceWorkerRegistration | undefined;
  let found = '';
  navigator.serviceWorker
    .register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((r) => (reg = r))
    .catch(() => {});

  const check = async (justOpened: boolean) => {
    reg?.update().catch(() => {});
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const { build } = (await res.json()) as { build?: string };
      if (!build || build === BUILD_ID) return;
      // reload once by itself per new build; if that did not bring it (a cache in between), ask instead
      const tried = sessionStorage.getItem('ce-reload-for') === build;
      if (justOpened && !tried) {
        sessionStorage.setItem('ce-reload-for', build);
        await applyUpdate();
      } else if (found !== build) {
        found = build;
        onUpdate(build);
      }
    } catch {
      /* offline: keep the cached copy */
    }
  };

  if (document.readyState === 'complete') check(true);
  else window.addEventListener('load', () => check(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check(true));
  window.addEventListener('online', () => check(false));
  setInterval(() => document.visibilityState === 'visible' && check(false), 15 * 60 * 1000);
}

/** Fetch the new page past every cache, let the worker store it, then load it. */
export async function applyUpdate(): Promise<void> {
  try {
    await fetch('./index.html', { cache: 'reload' });
    const regs = await navigator.serviceWorker?.getRegistrations();
    await Promise.all((regs ?? []).map((r) => r.update().catch(() => {})));
  } catch {
    /* reload anyway */
  }
  location.reload();
}
