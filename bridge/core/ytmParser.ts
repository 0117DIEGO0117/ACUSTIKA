import { t } from '../i18n';
import type {
  BrowseItemKind,
  RemoteBrowseItem,
  RemoteBrowseResult,
  RemoteBrowseSection,
  RemoteQueueItem,
  RemoteSearchChip,
  RemoteSearchResult,
} from '../types';

type JsonObj = Record<string, unknown>;

function asObj(val: unknown): JsonObj | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as JsonObj) : null;
}

function asArr(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asStr(val: unknown): string {
  return typeof val === 'string' ? val : '';
}

function runsText(node: unknown): string {
  const obj = asObj(node);
  if (!obj) return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  return asArr(obj.runs)
    .map((r) => asStr(asObj(r)?.text))
    .join('')
    .trim();
}

function pickThumb(thumbContainer: unknown): string {
  const obj = asObj(thumbContainer);
  const direct = asArr(obj?.thumbnails);
  const nested = asArr(
    asObj(asObj(obj?.musicThumbnailRenderer)?.thumbnail)?.thumbnails,
  );
  const cropped = asArr(
    asObj(asObj(obj?.croppedSquareThumbnailRenderer)?.thumbnail)?.thumbnails,
  );
  const list = direct.length ? direct : nested.length ? nested : cropped;
  const last = asObj(list[list.length - 1]);
  return asStr(last?.url).split('?')[0];
}

interface NavExtract {
  videoId?: string;
  playlistId?: string;
  browseId?: string;
  params?: string;
  pageType?: string;
}

function extractNav(endpoint: unknown): NavExtract {
  const ep = asObj(endpoint);
  if (!ep) return {};

  const watch = asObj(ep.watchEndpoint);
  if (watch) {
    return {
      videoId: asStr(watch.videoId) || undefined,
      playlistId: asStr(watch.playlistId) || undefined,
      params: asStr(watch.params) || undefined,
    };
  }

  const watchPl = asObj(ep.watchPlaylistEndpoint);
  if (watchPl) {
    return {
      playlistId: asStr(watchPl.playlistId) || undefined,
      params: asStr(watchPl.params) || undefined,
    };
  }

  const browse = asObj(ep.browseEndpoint);
  if (browse) {
    const browseId = asStr(browse.browseId) || undefined;
    const cfg = asObj(
      asObj(browse.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig,
    );
    const pageType = asStr(cfg?.pageType) || undefined;
    const playlistId =
      browseId && browseId.startsWith('VL') ? browseId.slice(2) : undefined;
    return {
      browseId,
      playlistId,
      params: asStr(browse.params) || undefined,
      pageType,
    };
  }

  return {};
}

function inferKind(nav: NavExtract, subtitle: string, sectionTitle = ''): BrowseItemKind {
  if (nav.pageType === 'MUSIC_PAGE_TYPE_ALBUM') return 'album';
  if (nav.pageType === 'MUSIC_PAGE_TYPE_PLAYLIST') return 'playlist';
  if (nav.pageType === 'MUSIC_PAGE_TYPE_ARTIST') return 'artist';
  if (nav.videoId) {
    return /video/i.test(subtitle) || /video/i.test(sectionTitle) ? 'video' : 'song';
  }
  if (nav.playlistId || nav.browseId?.startsWith('VL')) return 'playlist';
  if (nav.browseId?.startsWith('MPRE')) return 'album';
  if (nav.browseId?.startsWith('UC')) return 'artist';
  return 'song';
}

function parseResponsiveItem(rawItem: unknown, sectionTitle: string): RemoteBrowseItem | null {
  const item = asObj(rawItem);
  if (!item) return null;

  const cols = asArr(item.flexColumns);
  const col0Runs = asArr(
    asObj(asObj(cols[0])?.musicResponsiveListItemFlexColumnRenderer)?.text &&
      asObj(asObj(asObj(cols[0])?.musicResponsiveListItemFlexColumnRenderer)?.text)?.runs,
  );
  const title = col0Runs
    .map((r) => asStr(asObj(r)?.text))
    .join('')
    .trim();
  if (!title) return null;

  const subtitleParts: string[] = [];
  for (let i = 1; i < cols.length; i++) {
    const colText = runsText(
      asObj(asObj(cols[i])?.musicResponsiveListItemFlexColumnRenderer)?.text,
    );
    if (colText) subtitleParts.push(colText);
  }
  let duration = '';
  for (const fc of asArr(item.fixedColumns)) {
    const txt = runsText(
      asObj(asObj(fc)?.musicResponsiveListItemFixedColumnRenderer)?.text,
    );
    if (txt) duration = txt;
  }

  let nav = extractNav(item.navigationEndpoint);
  if (!nav.videoId && !nav.playlistId) {
    const playEp = asObj(
      asObj(asObj(asObj(item.overlay)?.musicItemThumbnailOverlayRenderer)?.content)
        ?.musicPlayButtonRenderer,
    )?.playNavigationEndpoint;
    const playNav = extractNav(playEp);
    nav = {
      ...nav,
      videoId: playNav.videoId || nav.videoId,
      playlistId: playNav.playlistId || nav.playlistId,
      params: playNav.params || nav.params,
    };
  }
  if (!nav.videoId && !nav.browseId) {
    for (const run of col0Runs) {
      const rNav = extractNav(asObj(run)?.navigationEndpoint);
      if (rNav.videoId || rNav.browseId || rNav.playlistId) {
        nav = { ...rNav, ...nav };
        break;
      }
    }
  }
  if (!nav.videoId && !nav.playlistId) {
    const vid = asStr(asObj(item.playlistItemData)?.videoId);
    if (vid) nav.videoId = vid;
  }

  if (!nav.videoId && !nav.playlistId && !nav.browseId) return null;

  const subtitle = subtitleParts.join(' · ');
  const kind = inferKind(nav, subtitle, sectionTitle);
  const thumbnail =
    pickThumb(item.thumbnail) ||
    (nav.videoId ? `https://i.ytimg.com/vi/${nav.videoId}/hqdefault.jpg` : '');

  return {
    title,
    subtitle,
    kind,
    thumbnail,
    videoId: nav.videoId,
    playlistId: nav.playlistId,
    browseId: nav.browseId,
    params: nav.params,
    duration: duration || undefined,
  };
}

function parseTwoRowItem(rawItem: unknown, sectionTitle: string): RemoteBrowseItem | null {
  const item = asObj(rawItem);
  if (!item) return null;

  const title = runsText(item.title);
  if (!title) return null;

  const subtitle = runsText(item.subtitle);
  const nav = extractNav(item.navigationEndpoint);
  const playEp = asObj(
    asObj(asObj(asObj(item.thumbnailOverlay)?.musicItemThumbnailOverlayRenderer)?.content)
      ?.musicPlayButtonRenderer,
  )?.playNavigationEndpoint;
  const playNav = extractNav(playEp);

  const merged: NavExtract = {
    videoId: playNav.videoId || nav.videoId,
    playlistId: playNav.playlistId || nav.playlistId,
    browseId: nav.browseId,
    params: playNav.params || nav.params,
    pageType: nav.pageType,
  };
  if (!merged.videoId && !merged.playlistId && !merged.browseId) return null;

  return {
    title,
    subtitle,
    kind: inferKind(merged, subtitle, sectionTitle),
    thumbnail: pickThumb(item.thumbnailRenderer),
    videoId: merged.videoId,
    playlistId: merged.playlistId,
    browseId: merged.browseId,
    params: merged.params,
  };
}

function parseCardShelf(rawCard: unknown): RemoteBrowseSection | null {
  const card = asObj(rawCard);
  if (!card) return null;
  const title = runsText(card.title);
  if (!title) return null;

  const subtitle = runsText(card.subtitle);
  const titleRuns = asArr(asObj(card.title)?.runs);
  let nav = extractNav(asObj(titleRuns[0])?.navigationEndpoint ?? card.onTap);

  for (const btn of asArr(card.buttons)) {
    const bNav = extractNav(asObj(asObj(btn)?.buttonRenderer)?.command);
    if (bNav.videoId || bNav.playlistId) {
      nav = {
        ...nav,
        videoId: nav.videoId || bNav.videoId,
        playlistId: nav.playlistId || bNav.playlistId,
        params: bNav.params || nav.params,
      };
      break;
    }
  }
  if (!nav.videoId && !nav.playlistId && !nav.browseId) return null;

  const items: RemoteBrowseItem[] = [
    {
      title,
      subtitle,
      kind: inferKind(nav, subtitle),
      thumbnail:
        pickThumb(card.thumbnail) ||
        (nav.videoId ? `https://i.ytimg.com/vi/${nav.videoId}/hqdefault.jpg` : ''),
      videoId: nav.videoId,
      playlistId: nav.playlistId,
      browseId: nav.browseId,
      params: nav.params,
    },
  ];
  for (const sub of asArr(card.contents)) {
    const parsed = parseResponsiveItem(asObj(sub)?.musicResponsiveListItemRenderer, 'Mejor resultado');
    if (parsed) items.push(parsed);
  }
  return { title: runsText(card.header) || 'Mejor resultado', items };
}

function collectSections(rawList: unknown[]): RemoteBrowseSection[] {
  const sections: RemoteBrowseSection[] = [];
  for (const entry of rawList) {
    const sec = asObj(entry);
    if (!sec) continue;
    if (sec.musicCardShelfRenderer) {
      const cardSection = parseCardShelf(sec.musicCardShelfRenderer);
      if (cardSection?.items.length) sections.push(cardSection);
      continue;
    }
    const shelf = asObj(sec.musicShelfRenderer);
    if (shelf) {
      const title = runsText(shelf.title);
      const items = asArr(shelf.contents)
        .map((it) => {
          const obj = asObj(it);
          return (
            parseResponsiveItem(obj?.musicResponsiveListItemRenderer, title) ??
            parseTwoRowItem(obj?.musicTwoRowItemRenderer, title)
          );
        })
        .filter((x): x is RemoteBrowseItem => Boolean(x));
      if (items.length) sections.push({ title: title || 'Resultados', items });
      continue;
    }
    const carousel = asObj(sec.musicCarouselShelfRenderer);
    if (carousel) {
      const header = runsText(
        asObj(asObj(carousel.header)?.musicCarouselShelfBasicHeaderRenderer)?.title,
      );
      const items = asArr(carousel.contents)
        .map((it) => {
          const obj = asObj(it);
          return (
            parseTwoRowItem(obj?.musicTwoRowItemRenderer, header) ??
            parseResponsiveItem(obj?.musicResponsiveListItemRenderer, header)
          );
        })
        .filter((x): x is RemoteBrowseItem => Boolean(x));
      if (items.length) sections.push({ title: header || 'Para ti', items });
      continue;
    }
    const playlistShelf = asObj(sec.musicPlaylistShelfRenderer);
    if (playlistShelf) {
      const items = asArr(playlistShelf.contents)
        .map((it) => parseResponsiveItem(asObj(it)?.musicResponsiveListItemRenderer, 'Playlist'))
        .filter((x): x is RemoteBrowseItem => Boolean(x));
      if (items.length) sections.push({ title: 'Canciones', items });
      continue;
    }
    const grid = asObj(sec.gridRenderer);
    if (grid) {
      const header = runsText(asObj(asObj(grid.header)?.gridHeaderRenderer)?.title);
      const items = asArr(grid.items)
        .map((it) => {
          const obj = asObj(it);
          return (
            parseTwoRowItem(obj?.musicTwoRowItemRenderer, header) ??
            parseResponsiveItem(obj?.musicResponsiveListItemRenderer, header)
          );
        })
        .filter((x): x is RemoteBrowseItem => Boolean(x));
      if (items.length) sections.push({ title: header || 'Biblioteca', items });
      continue;
    }
    const itemSection = asObj(sec.itemSectionRenderer);
    if (itemSection) {
      sections.push(...collectSections(asArr(itemSection.contents)));
    }
  }
  return sections;
}

export function parseSearchResponse(raw: unknown): RemoteSearchResult {
  const root = asObj(raw);
  const tabs = asArr(asObj(asObj(root?.contents)?.tabbedSearchResultsRenderer)?.tabs);
  const secList = asObj(asObj(asObj(asObj(tabs[0])?.tabRenderer)?.content)?.sectionListRenderer);
  const rawChips = asArr(asObj(asObj(secList?.header)?.chipCloudRenderer)?.chips);
  const chips: RemoteSearchChip[] = rawChips
    .map((c) => {
      const r = asObj(asObj(c)?.chipCloudChipRenderer);
      const label = runsText(r?.text);
      const params = asStr(asObj(asObj(r?.navigationEndpoint)?.searchEndpoint)?.params);
      return label && params ? { label, params } : null;
    })
    .filter((x): x is RemoteSearchChip => Boolean(x));
  return { chips, sections: collectSections(asArr(secList?.contents)) };
}

export function parseBrowseResponse(raw: unknown, browseId: string): RemoteBrowseResult {
  const root = asObj(raw);
  const contents = asObj(root?.contents);
  const single = asObj(contents?.singleColumnBrowseResultsRenderer);
  const twoCol = asObj(contents?.twoColumnBrowseResultsRenderer);
  const tabs = asArr((single ?? twoCol)?.tabs);
  const firstTabList = asArr(
    asObj(asObj(asObj(asObj(tabs[0])?.tabRenderer)?.content)?.sectionListRenderer)?.contents,
  );
  const secondaryList = asArr(
    asObj(asObj(twoCol?.secondaryContents)?.sectionListRenderer)?.contents,
  );

  let headerTitle = '';
  let headerSubtitle = '';
  let headerThumb = '';
  let playPlaylistId: string | undefined;
  let playVideoId: string | undefined;
  let playParams: string | undefined;

  const topHeaderObj =
    asObj(asObj(root?.header)?.musicDetailHeaderRenderer) ??
    asObj(asObj(root?.header)?.musicImmersiveHeaderRenderer) ??
    asObj(asObj(firstTabList[0])?.musicResponsiveHeaderRenderer) ??
    asObj(
      asObj(asObj(asObj(firstTabList[0])?.musicEditablePlaylistDetailHeaderRenderer)?.header)
        ?.musicResponsiveHeaderRenderer,
    );

  if (topHeaderObj) {
    headerTitle = runsText(topHeaderObj.title);
    headerSubtitle = [
      runsText(topHeaderObj.subtitle),
      runsText(topHeaderObj.straplineTextOne),
      runsText(topHeaderObj.secondSubtitle),
    ]
      .filter(Boolean)
      .join(' · ');
    headerThumb = pickThumb(topHeaderObj.thumbnail);

    for (const b of asArr(topHeaderObj.buttons)) {
      const btnObj = asObj(b);
      const playNav = extractNav(
        asObj(btnObj?.musicPlayButtonRenderer)?.playNavigationEndpoint ??
          asObj(btnObj?.buttonRenderer)?.command,
      );
      if (playNav.playlistId || playNav.videoId) {
        playPlaylistId = playNav.playlistId;
        playVideoId = playNav.videoId;
        playParams = playNav.params;
        break;
      }
    }
  }

  if (!playPlaylistId && browseId.startsWith('VL')) {
    playPlaylistId = browseId.slice(2);
  }

  const sections = collectSections([...secondaryList, ...firstTabList]);
  if (!playVideoId && !playPlaylistId && sections[0]?.items[0]) {
    playVideoId = sections[0].items[0].videoId;
    playPlaylistId = sections[0].items[0].playlistId;
  }

  return {
    title: headerTitle || sections[0]?.title || 'Acustika',
    subtitle: headerSubtitle,
    thumbnail: headerThumb,
    playPlaylistId,
    playVideoId,
    playParams,
    sections,
  };
}

interface RawQueueItem {
  playlistPanelVideoRenderer?: {
    videoId?: string;
    selected?: boolean;
    title?: { runs?: Array<{ text?: string }> };
    shortBylineText?: { runs?: Array<{ text?: string }> };
    lengthText?: { runs?: Array<{ text?: string }> };
    thumbnail?: { thumbnails?: Array<{ url?: string }> };
  };
  playlistPanelVideoWrapperRenderer?: {
    primaryRenderer?: {
      playlistPanelVideoRenderer?: RawQueueItem['playlistPanelVideoRenderer'];
    };
  };
}

export function parseQueueItems(items: RawQueueItem[]): RemoteQueueItem[] {
  const result: RemoteQueueItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const renderer =
      items[i].playlistPanelVideoRenderer ??
      items[i].playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
    if (!renderer) continue;
    const title = renderer.title?.runs?.map((r) => r.text ?? '').join('').trim() ?? '';
    const artist =
      renderer.shortBylineText?.runs?.map((r) => r.text ?? '').join('').trim() ?? '';
    const duration =
      renderer.lengthText?.runs?.map((r) => r.text ?? '').join('').trim() ?? '';
    const thumbs = renderer.thumbnail?.thumbnails ?? [];
    const thumbnail = thumbs[thumbs.length - 1]?.url?.split('?')[0] ?? '';

    result.push({
      index: i,
      videoId: renderer.videoId ?? '',
      title: title || t('Untitled', 'Sin título'),
      artist,
      duration,
      thumbnail,
      selected: Boolean(renderer.selected),
    });
  }
  return result;
}
