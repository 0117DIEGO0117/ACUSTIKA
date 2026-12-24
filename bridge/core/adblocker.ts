interface AdContainer {
  playerAds?: unknown;
  adPlacements?: unknown;
  adSlots?: unknown;
  playerResponse?: AdContainer;
  ytInitialPlayerResponse?: AdContainer;
  [key: string]: unknown;
}

const AD_URL_PATTERNS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  '/pagead/',
  '/api/stats/ads',
  '/ptracking',
];

function stripAdsFromObject(obj: unknown): unknown {
  if (!obj || typeof obj !== 'object') return obj;
  const target = obj as AdContainer;
  delete target.playerAds;
  delete target.adPlacements;
  delete target.adSlots;
  if (target.playerResponse && typeof target.playerResponse === 'object') {
    stripAdsFromObject(target.playerResponse);
  }
  if (
    target.ytInitialPlayerResponse &&
    typeof target.ytInitialPlayerResponse === 'object'
  ) {
    stripAdsFromObject(target.ytInitialPlayerResponse);
  }
  return target;
}

function trapGlobalAdPath(root: object, path: string[]): void {
  let current: object = root;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    const existing = Reflect.get(current, key);
    if (existing && typeof existing === 'object') {
      current = existing;
      continue;
    }
    let backing: Record<string, unknown> = {};
    try {
      Object.defineProperty(current, key, {
        configurable: true,
        get: () => backing,
        set: (val: unknown) => {
          if (val && typeof val === 'object') {
            stripAdsFromObject(val);
            backing = val as Record<string, unknown>;
            trapAdLeaf(backing, path[path.length - 1]);
          }
        },
      });
    } catch {
      return;
    }
    current = backing;
  }
  trapAdLeaf(current, path[path.length - 1]);
}

function trapAdLeaf(target: object, prop: string): void {
  try {
    const desc = Object.getOwnPropertyDescriptor(target, prop);
    if (desc && desc.configurable === false) return;
    Reflect.deleteProperty(target, prop);
    Object.defineProperty(target, prop, {
      configurable: true,
      get: () => undefined,
      set: () => {},
    });
  } catch {
    // ignore non-configurable fields
  }
}

let adblockerInstalled = false;

export function installAdblocker(isEnabled: () => boolean): void {
  if (adblockerInstalled) return;
  adblockerInstalled = true;

  const origParse = JSON.parse;
  JSON.parse = new Proxy(origParse, {
    apply(target, thisArg, args: [string, ((this: unknown, k: string, v: unknown) => unknown)?]) {
      const parsed = Reflect.apply(target, thisArg, args);
      return isEnabled() ? stripAdsFromObject(parsed) : parsed;
    },
  });

  const origRespJson = Response.prototype.json;
  Response.prototype.json = new Proxy(origRespJson, {
    apply(target, thisArg, args) {
      return (Reflect.apply(target, thisArg, args) as Promise<unknown>).then(
        (res) => (isEnabled() ? stripAdsFromObject(res) : res),
      );
    },
  });

  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (isEnabled()) {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (AD_URL_PATTERNS.some((p) => url.includes(p))) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
    }
    return origFetch(input, init);
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    asyncFlag?: boolean,
    user?: string | null,
    password?: string | null,
  ) {
    const str = String(url);
    if (isEnabled() && AD_URL_PATTERNS.some((p) => str.includes(p))) {
      return origOpen.call(
        this,
        method,
        'data:text/plain,',
        asyncFlag ?? true,
        user ?? null,
        password ?? null,
      );
    }
    return origOpen.call(
      this,
      method,
      url,
      asyncFlag ?? true,
      user ?? null,
      password ?? null,
    );
  };

  for (const chain of [
    ['playerResponse', 'adPlacements'],
    ['ytInitialPlayerResponse', 'playerAds'],
    ['ytInitialPlayerResponse', 'adPlacements'],
    ['ytInitialPlayerResponse', 'adSlots'],
  ]) {
    trapGlobalAdPath(window, chain);
  }
}

export function attachDomAdSkipper(isEnabled: () => boolean): () => void {
  const timer = window.setInterval(() => {
    if (!isEnabled()) return;
    const movie = document.querySelector('#movie_player');
    if (movie?.classList.contains('ad-showing')) {
      const skipBtn = document.querySelector<HTMLElement>(
        '.ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern',
      );
      if (skipBtn) {
        skipBtn.click();
      } else {
        const video = document.querySelector<HTMLVideoElement>('video');
        if (video && Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = video.duration;
        }
      }
    }
    document
      .querySelectorAll(
        'ytmusic-mealbar-promo-renderer, .ytp-ad-overlay-container, .ytp-ad-module',
      )
      .forEach((el) => el.remove());
  }, 600);

  return () => window.clearInterval(timer);
}
