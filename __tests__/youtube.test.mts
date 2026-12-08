import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  extractYouTubeVideoId,
  isAllowedYouTubeEmbedNavigation,
} from '../utils/youtube.ts';

test('extractYouTubeVideoId extrai IDs válidos de URLs suportadas do YouTube', () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'dQw4w9WgXcQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://m.youtube.com/watch?v=abc_DEF-123&t=42s'),
    'abc_DEF-123',
  );
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=token123'),
    'dQw4w9WgXcQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1'),
    'dQw4w9WgXcQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'),
    'dQw4w9WgXcQ',
  );
  assert.equal(
    extractYouTubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'),
    'dQw4w9WgXcQ',
  );
});

test('extractYouTubeVideoId rejeita URLs inválidas, maliciosas ou com ID fora do padrão', () => {
  assert.equal(extractYouTubeVideoId(null), null);
  assert.equal(extractYouTubeVideoId(undefined), null);
  assert.equal(extractYouTubeVideoId(''), null);
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeVideoId('https://evilyoutube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=curto'), null);
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ!'), null);
  assert.equal(extractYouTubeVideoId('https://www.vimeo.com/123456789'), null);
});

test('buildYouTubeEmbedUrl e buildYouTubeWatchUrl geram URLs esperadas', () => {
  assert.equal(
    buildYouTubeEmbedUrl('dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1&fs=1',
  );
  assert.equal(
    buildYouTubeWatchUrl('dQw4w9WgXcQ'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
});

test('isAllowedYouTubeEmbedNavigation permite apenas about:blank e embeds HTTPS', () => {
  assert.equal(isAllowedYouTubeEmbedNavigation('about:blank'), true);
  assert.equal(
    isAllowedYouTubeEmbedNavigation('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1'),
    true,
  );
  assert.equal(
    isAllowedYouTubeEmbedNavigation('https://www.youtube.com/embed/dQw4w9WgXcQ'),
    true,
  );

  assert.equal(
    isAllowedYouTubeEmbedNavigation('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    false,
  );
  assert.equal(
    isAllowedYouTubeEmbedNavigation('http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'),
    false,
  );
  assert.equal(
    isAllowedYouTubeEmbedNavigation('https://example.com/embed/dQw4w9WgXcQ'),
    false,
  );
  assert.equal(isAllowedYouTubeEmbedNavigation('javascript:alert(1)'), false);
});
