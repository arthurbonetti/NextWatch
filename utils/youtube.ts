const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const ALLOWED_EMBED_HOSTS = new Set([
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
]);

export const YOUTUBE_EMBED_REFERER = 'https://com.arthurbonetti.nextwatch/';

function sanitizeVideoId(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  return YOUTUBE_VIDEO_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * Extrai e valida o ID de 11 caracteres de uma URL oficial do YouTube.
 */
export function extractYouTubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
    const [firstSegment] = parsed.pathname.split('/').filter(Boolean);
    return sanitizeVideoId(firstSegment);
  }

  const queryId = sanitizeVideoId(parsed.searchParams.get('v'));
  if (queryId) {
    return queryId;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length >= 2 && (segments[0] === 'embed' || segments[0] === 'shorts')) {
    return sanitizeVideoId(segments[1]);
  }

  return null;
}

/**
 * Monta a URL de embed leve (sem JS API) no domínio privacy-enhanced.
 */
export function buildYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&playsinline=1&fs=1`;
}

/**
 * Monta a URL padrão do YouTube para abrir no app ou navegador externo.
 */
export function buildYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/**
 * Restringe a navegação principal do WebView apenas ao player incorporado do YouTube.
 */
export function isAllowedYouTubeEmbedNavigation(url: string): boolean {
  if (url === 'about:blank') return true;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  return ALLOWED_EMBED_HOSTS.has(hostname) && parsed.pathname.startsWith('/embed/');
}
