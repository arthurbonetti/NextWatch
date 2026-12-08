import { Component, type ReactNode, useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import WebView from 'react-native-webview';

import {
  buildYouTubeEmbedUrl,
  isAllowedYouTubeEmbedNavigation,
  YOUTUBE_EMBED_REFERER,
} from '@/utils/youtube';

import type { TrailerEmbedProps } from './TrailerEmbed.types';

type ErrorBoundaryProps = {
  onError: () => void;
  children: ReactNode;
};

type ErrorBoundaryState = {
  failed: boolean;
};

class WebViewErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

/**
 * Player YouTube embarcado via WebView nativo, montado apenas sob demanda
 * e com travas de navegação para não abrir o site completo dentro do app.
 */
export function TrailerEmbed({
  videoId,
  onLoadEnd,
  onError,
  onOpenExternal,
}: TrailerEmbedProps) {
  const webViewRef = useRef<WebView>(null);

  const source = useMemo(
    () => ({
      uri: buildYouTubeEmbedUrl(videoId),
      headers: { Referer: YOUTUBE_EMBED_REFERER },
    }),
    [videoId],
  );

  useEffect(() => {
    const view = webViewRef.current;
    return () => {
      // Interrompe imediatamente carregamento/decodificação ao desmontar o modal.
      view?.stopLoading();
    };
  }, []);

  return (
    <WebViewErrorBoundary onError={onError}>
      <WebView
        ref={webViewRef}
        source={source}
        originWhitelist={['https://*']}
        style={styles.webview}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled={false}
        setSupportMultipleWindows={false}
        bounces={false}
        scrollEnabled={false}
        overScrollMode="never"
        onLoadEnd={onLoadEnd}
        onError={onError}
        onHttpError={({ nativeEvent }) => {
          if (nativeEvent.statusCode >= 400) {
            onError();
          }
        }}
        onShouldStartLoadWithRequest={(request) => {
          if (
            isAllowedYouTubeEmbedNavigation(request.url) ||
            (request.isTopFrame === false && request.url.startsWith('https://'))
          ) {
            return true;
          }
          if (request.url.startsWith('https://')) {
            onOpenExternal(request.url);
          }
          return false;
        }}
      />
    </WebViewErrorBoundary>
  );
}

const styles = StyleSheet.create({
  webview: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
