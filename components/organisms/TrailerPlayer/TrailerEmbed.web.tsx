import type { CSSProperties } from 'react';

import { buildYouTubeEmbedUrl } from '@/utils/youtube';

import type { TrailerEmbedProps } from './TrailerEmbed.types';

const IFRAME_STYLE: CSSProperties = {
  width: '100%',
  height: '100%',
  border: 'none',
  display: 'block',
  backgroundColor: '#000000',
};

/**
 * Renderiza o embed do YouTube via iframe nativo na Web sem carregar WebView mobile.
 */
export function TrailerEmbed({ videoId, titleName, onLoadEnd, onError }: TrailerEmbedProps) {
  return (
    <iframe
      src={buildYouTubeEmbedUrl(videoId)}
      title={`Trailer de ${titleName}`}
      style={IFRAME_STYLE}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      onLoad={onLoadEnd}
      onError={onError}
    />
  );
}
