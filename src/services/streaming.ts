import type { StreamSlot } from '../types/amp';

const AUDIO_URL_RE = /\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?.*)?$/i;

export interface SpotifyEmbedController {
  addListener: (
    event: string,
    cb: (e: {
      data?: {
        position?: number;
        duration?: number;
        isPaused?: boolean;
        isBuffering?: boolean;
        playingURI?: string;
      };
    }) => void,
  ) => void;
  loadUri: (uri: string, preferVideo?: boolean, startAt?: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  restart: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
}

export interface SpotifyIFrameAPI {
  createController: (
    element: HTMLElement,
    options: { width?: string | number; height?: string | number; uri: string },
    callback: (controller: SpotifyEmbedController) => void,
  ) => void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIFrameAPI) => void;
    __spotifyIframeApi?: SpotifyIFrameAPI;
  }
}

let iframeApiPromise: Promise<SpotifyIFrameAPI> | null = null;

export function loadSpotifyIFrameApi(): Promise<SpotifyIFrameAPI> {
  if (window.__spotifyIframeApi) {
    return Promise.resolve(window.__spotifyIframeApi);
  }
  if (!iframeApiPromise) {
    iframeApiPromise = new Promise<SpotifyIFrameAPI>((resolve) => {
      const prevReady = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = (api) => {
        window.__spotifyIframeApi = api;
        prevReady?.(api);
        resolve(api);
      };
      if (
        !document.querySelector(
          'script[src="https://open.spotify.com/embed/iframe-api/v1"]',
        )
      ) {
        const script = document.createElement('script');
        script.src = 'https://open.spotify.com/embed/iframe-api/v1';
        script.async = true;
        document.body.appendChild(script);
      }
    });
  }
  return iframeApiPromise;
}

export async function fetchSpotifyOEmbed(
  spotifyUrl: string,
): Promise<{ title?: string; thumbnailUrl?: string } | null> {
  try {
    const res = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      thumbnail_url?: string;
    };
    return {
      title: data.title,
      thumbnailUrl: data.thumbnail_url,
    };
  } catch {
    return null;
  }
}

export function parseStreamUrlToSlot(
  rawUrl: string,
  labelHint?: string,
): StreamSlot | null {
  const input = rawUrl.trim();
  if (!input) return null;

  const uriMatch = input.match(
    /^spotify:(track|album|playlist|episode):([a-zA-Z0-9]+)$/,
  );
  if (uriMatch) {
    const [, kind, id] = uriMatch;
    return {
      id: `sp-${id}-${Date.now()}`,
      provider: 'spotify',
      title: labelHint || `Spotify ${kind.toUpperCase()}`,
      subtitle: `spotify:${kind}:${id}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      originalUrl: `https://open.spotify.com/${kind}/${id}`,
      uri: input,
    };
  }

  const spMatch = input.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode)\/([a-zA-Z0-9]+)/,
  );
  if (spMatch) {
    const [, kind, id] = spMatch;
    return {
      id: `sp-${id}-${Date.now()}`,
      provider: 'spotify',
      title: labelHint || `Spotify ${kind.toUpperCase()}`,
      subtitle: `ID ${id}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      originalUrl: input,
      uri: `spotify:${kind}:${id}`,
    };
  }

  const amMatch = input.match(/^https?:\/\/(?:embed\.)?music\.apple\.com\/(.+)$/);
  if (amMatch) {
    const cleanPath = amMatch[1];
    return {
      id: `am-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      provider: 'apple',
      title: labelHint || 'Apple Music Stream',
      subtitle: 'Apple Music Stream',
      embedUrl: `https://embed.music.apple.com/${cleanPath}`,
      originalUrl: input,
    };
  }

  if (/^https?:\/\/(?:m\.)?soundcloud\.com\/.+/.test(input)) {
    return {
      id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      provider: 'soundcloud',
      title: labelHint || 'SoundCloud Track',
      subtitle: 'SoundCloud Stream',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(input)}&color=%23ffffff&auto_play=false&show_teaser=false`,
      originalUrl: input,
    };
  }

  if (/^https?:\/\/(?:www\.)?jiosaavn\.com\/.+/.test(input)) {
    return {
      id: `js-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      provider: 'jiosaavn',
      title: labelHint || 'JioSaavn Stream',
      subtitle: 'JioSaavn Tab Route',
      embedUrl: input,
      originalUrl: input,
    };
  }

  if (/^https?:\/\/.+/.test(input) && AUDIO_URL_RE.test(input)) {
    const fileName =
      input.split('/').pop()?.split('?')[0] || 'Direct Audio Stream';
    return {
      id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      provider: 'direct',
      title: labelHint || decodeURIComponent(fileName),
      subtitle: 'Direct Audio Stream',
      embedUrl: '',
      originalUrl: input,
      audioUrl: input,
    };
  }

  return null;
}

export async function searchAudiusFullTracks(
  query: string,
): Promise<StreamSlot[]> {
  const term = query.trim();
  if (!term) return [];

  const url = new URL('https://api.audius.co/v1/tracks/search');
  url.searchParams.set('query', term);
  url.searchParams.set('app_name', 'GENXAMP');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Audius search error (${res.status})`);
  }

  const json = (await res.json()) as {
    data?: Array<{
      id?: string;
      title?: string;
      duration?: number;
      permalink?: string;
      genre?: string;
      user?: { name?: string; handle?: string };
      artwork?: { '150x150'?: string; '480x480'?: string };
    }>;
  };

  return (json.data ?? [])
    .filter((t) => t.id && t.title)
    .slice(0, 12)
    .map((t) => {
      const id = t.id!;
      const artist = t.user?.name || t.user?.handle || 'Audius Artist';
      const dur = typeof t.duration === 'number' ? t.duration : undefined;
      return {
        id: `aud-${id}`,
        provider: 'audius' as const,
        title: t.title!,
        subtitle: `${artist}${t.genre ? ` · ${t.genre}` : ''}`,
        embedUrl: '',
        originalUrl: t.permalink
          ? `https://audius.co${t.permalink}`
          : `https://audius.co/tracks/${id}`,
        audioUrl: `https://api.audius.co/v1/tracks/${id}/stream?app_name=GENXAMP`,
        artworkUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'],
        durationSec: dur,
        isFullLength: true,
      };
    });
}

export async function searchPublicCatalog(
  query: string,
): Promise<StreamSlot[]> {
  const term = query.trim();
  if (!term) return [];

  // Search full-length Audius tracks + iTunes catalog in parallel
  const [audiusRes, itunesRes] = await Promise.allSettled([
    searchAudiusFullTracks(term),
    (async (): Promise<StreamSlot[]> => {
      const url = new URL('https://itunes.apple.com/search');
      url.searchParams.set('term', term);
      url.searchParams.set('entity', 'song');
      url.searchParams.set('limit', '6');

      const res = await fetch(url.toString());
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          artworkUrl100?: string;
          previewUrl?: string;
          trackViewUrl?: string;
        }>;
      };
      return (data.results ?? [])
        .filter((r) => r.trackName && (r.previewUrl || r.trackViewUrl))
        .map((r, idx) => {
          const viewUrl = r.trackViewUrl || '';
          const appleEmbed = viewUrl.replace(
            /^https?:\/\/music\.apple\.com\//,
            'https://embed.music.apple.com/',
          );
          return {
            id: `cat-${r.trackId ?? idx}-${Date.now()}`,
            provider: r.previewUrl ? 'direct' : 'apple',
            title: r.trackName || 'Unknown Track',
            subtitle: `${r.artistName || 'Artist'}${r.collectionName ? ` · ${r.collectionName}` : ''}`,
            embedUrl: appleEmbed,
            originalUrl: viewUrl || r.previewUrl || '',
            audioUrl: r.previewUrl,
            artworkUrl: r.artworkUrl100,
            durationSec: 30,
            isFullLength: false,
          };
        });
    })(),
  ]);

  const fullTracks =
    audiusRes.status === 'fulfilled' ? audiusRes.value : [];
  const previews =
    itunesRes.status === 'fulfilled' ? itunesRes.value : [];

  return [...fullTracks, ...previews];
}

export const CURATED_STREAM_SLOTS: StreamSlot[] = [
  {
    id: 'aud-YmJWK',
    provider: 'audius',
    title: 'Lo-Fi House Mix Vol. 13',
    subtitle: 'Audius · Full-Length Stream',
    embedUrl: '',
    originalUrl: 'https://audius.co',
    audioUrl: 'https://api.audius.co/v1/tracks/YmJWK/stream?app_name=GENXAMP',
    durationSec: 1800,
    isFullLength: true,
  },
  {
    id: 'curated-sp-1',
    provider: 'spotify',
    title: 'Midnight City',
    subtitle: 'Spotify Stream (30s Preview)',
    embedUrl:
      'https://open.spotify.com/embed/track/6GyFP1nfCDB8lbD2bG0Hq9?utm_source=generator&theme=0',
    originalUrl: 'https://open.spotify.com/track/6GyFP1nfCDB8lbD2bG0Hq9',
    durationSec: 30,
    isFullLength: false,
    uri: 'spotify:track:6GyFP1nfCDB8lbD2bG0Hq9',
  },
];
