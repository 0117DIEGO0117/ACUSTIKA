import { playYtmTarget } from '../core/playerBridge';
import type { AcustikaConfig, SongInfo, YtMusicPlayerApi } from '../types';

export async function togglePictureInPicture(): Promise<boolean> {
  const video = document.querySelector<HTMLVideoElement>('video');
  if (!video) return false;
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
      return false;
    }
    if (document.pictureInPictureEnabled) {
      await video.requestPictureInPicture();
      return true;
    }
  } catch {
    // Ignore when video track has no stream active
  }
  return false;
}

export async function requestTrackNotificationPermission(): Promise<void> {
  if ('Notification' in window && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Ignore declined permission
    }
  }
}

export function notifyTrackChangeIfNeeded(song: SongInfo, enabled: boolean): void {
  if (!enabled || !song.title || document.hasFocus()) return;
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(song.title, {
        body: song.artist || 'Acustika',
        icon: song.imageSrc,
        silent: true,
      });
    } catch {
      // Ignore OS notification denial
    }
  }
}

export function enforceAutoplayPreference(disableAutoplay: boolean): void {
  if (!disableAutoplay) return;
  const toggle = document.querySelector<HTMLElement>(
    'ytmusic-player-queue #automix-contents tp-yt-paper-toggle-button[checked], ytmusic-player-queue #autoplay tp-yt-paper-toggle-button[checked]',
  );
  toggle?.click();
}

export function checkAndSkipDisliked(skipDisliked: boolean): boolean {
  if (!skipDisliked) return false;
  const likeStatus = document
    .querySelector('#like-button-renderer')
    ?.getAttribute('like-status');
  if (likeStatus === 'DISLIKE') {
    document.querySelector<HTMLElement>('.next-button.ytmusic-player-bar')?.click();
    return true;
  }
  return false;
}

export function mountTopNavClock(isEnabled: () => boolean): () => void {
  let clockEl = document.getElementById('acustika-nav-clock');
  if (!clockEl) {
    clockEl = document.createElement('span');
    clockEl.id = 'acustika-nav-clock';
    clockEl.style.cssText =
      'display:none;align-items:center;padding:4px 10px;margin-right:8px;border-radius:999px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.14);color:rgba(255,255,255,0.88);font:600 12px/1 Segoe UI,sans-serif;font-variant-numeric:tabular-nums;';
  }

  const update = () => {
    const rightContent = document.querySelector('ytmusic-nav-bar #right-content');
    if (rightContent && clockEl && clockEl.parentElement !== rightContent) {
      rightContent.insertBefore(clockEl, rightContent.firstChild);
    }
    if (!clockEl) return;
    if (!isEnabled()) {
      clockEl.style.display = 'none';
      return;
    }
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    clockEl.textContent = `${hh}:${mm}`;
    clockEl.style.display = 'inline-flex';
  };

  update();
  const timer = window.setInterval(update, 5000);
  return () => {
    window.clearInterval(timer);
    clockEl?.remove();
  };
}

export function resumeLastSongIfConfigured(
  cfg: AcustikaConfig,
  getPlayerApi: () => YtMusicPlayerApi | null,
): void {
  if (!cfg.resumeOnStart || !cfg.lastSong.videoId) return;
  if (location.pathname === '/watch') return;

  const targetVid = cfg.lastSong.videoId;
  const targetPos = Math.max(0, cfg.lastSong.position || 0);
  playYtmTarget({ videoId: targetVid });

  if (targetPos > 3) {
    let attempts = 0;
    const seekTimer = window.setInterval(() => {
      attempts += 1;
      const api = getPlayerApi();
      const dur = api?.getDuration?.() ?? 0;
      if (api && dur > targetPos + 2) {
        api.seekTo?.(targetPos, true);
        window.clearInterval(seekTimer);
      } else if (attempts >= 20) {
        window.clearInterval(seekTimer);
      }
    }, 350);
  }
}
