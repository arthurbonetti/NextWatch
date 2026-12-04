import assert from 'node:assert/strict';
import test from 'node:test';

import { registerHookMocks } from './helpers/hookHarness.mts';

let currentPlatform: 'android' | 'ios' | 'web' = 'android';
const openedNativeUrls: string[] = [];

registerHookMocks({
  'expo-linking': {
    openURL: async (url: string) => {
      openedNativeUrls.push(url);
      return true;
    },
  },
  'react-native': {
    Platform: {
      get OS() {
        return currentPlatform;
      },
    },
  },
});

const {
  clearStreamingLinksCache,
  normalizeStreamingOfferUrl,
  prefetchStreamingPageUrls,
  resolveStreamingPageUrl,
} = await import('../services/streamingLinks.ts');

const { openStreamingService } = await import('../utils/linking.ts');

function mockJustWatchFetch(
  handler: (variables: { searchQuery: string; objectTypes: string[] }) => unknown,
) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as {
      variables: { searchQuery: string; objectTypes: string[] };
    };
    const payload = handler(parsed.variables);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = originalFetch;
  };
}

test('normalizeStreamingOfferUrl desembrulha afiliados, normaliza Apple TV+ e bloqueia hosts inválidos', () => {
  assert.equal(
    normalizeStreamingOfferUrl(
      'https://crunchyroll.pxf.io/xk92Nv?u=https%3A%2F%2Fwww.crunchyroll.com%2Fseries%2FGRDV0019R%2Fjujutsu-kaisen&subId3=justappsvod',
      'Crunchyroll',
    ),
    'https://www.crunchyroll.com/series/GRDV0019R/jujutsu-kaisen',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://tv.apple.com/br/episode/piloto/umc.cmc.abc123?showId=umc.cmc.1srk2goyh2q2zdxcx605w8vtx',
      'Apple TV+',
    ),
    'https://tv.apple.com/br/show/umc.cmc.1srk2goyh2q2zdxcx605w8vtx',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://app.primevideo.com/detail?gti=amzn1.dv.gti.123',
      'Max',
    ),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl('javascript:alert(1)', 'Netflix'),
    null,
  );
});

test('resolveStreamingPageUrl faz match por tmdbId, prioriza página da obra e ignora Amazon Channels', async (t) => {
  clearStreamingLinksCache();
  const restoreFetch = mockJustWatchFetch(() => ({
    data: {
      popularTitles: {
        edges: [
          {
            node: {
              objectType: 'SHOW',
              content: {
                title: 'Jujutsu Kaisen',
                originalReleaseYear: 2020,
                externalIds: { tmdbId: '95479' },
              },
              offers: [
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://app.primevideo.com/detail?gti=amzn1.dv.gti.channel',
                  package: { clearName: 'HBO Max Amazon Channel' },
                },
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://www.netflix.com/watch/999',
                  package: { clearName: 'Netflix' },
                },
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://www.netflix.com/title/81278456',
                  package: { clearName: 'Netflix' },
                },
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://www.disneyplus.com/browse/entity-3dd9925f-0eb8-46f4-93d0-30ba887fc8d3',
                  package: { clearName: 'Disney Plus' },
                },
              ],
            },
          },
        ],
      },
    },
  }));
  t.after(restoreFetch);

  const target = {
    id: 'tmdb-tv-95479',
    title: 'Jujutsu Kaisen',
    year: 2020,
    kind: 'Anime' as const,
  };

  const netflixUrl = await resolveStreamingPageUrl('Netflix', target);
  const disneyUrl = await resolveStreamingPageUrl('Disney+', target);
  const maxUrl = await resolveStreamingPageUrl('Max', target);

  assert.equal(netflixUrl, 'https://www.netflix.com/title/81278456');
  assert.equal(disneyUrl, 'https://www.disneyplus.com/browse/entity-3dd9925f-0eb8-46f4-93d0-30ba887fc8d3');
  assert.equal(maxUrl, null);
});

test('resolveStreamingPageUrl usa originalTitle e fallback de homepage do TMDB', async (t) => {
  clearStreamingLinksCache();
  const seenQueries: string[] = [];
  const restoreFetch = mockJustWatchFetch(({ searchQuery }) => {
    seenQueries.push(searchQuery);
    if (searchQuery === 'Severance') {
      return {
        data: {
          popularTitles: {
            edges: [
              {
                node: {
                  objectType: 'SHOW',
                  content: {
                    title: 'Separação',
                    originalReleaseYear: 2022,
                    externalIds: { tmdbId: '95396' },
                  },
                  offers: [
                    {
                      monetizationType: 'FLATRATE',
                      standardWebURL:
                        'https://tv.apple.com/br/episode/ep1/umc.cmc.ep1?showId=umc.cmc.1srk2goyh2q2zdxcx605w8vtx',
                      package: { clearName: 'Apple TV' },
                    },
                  ],
                },
              },
            ],
          },
        },
      };
    }
    return { data: { popularTitles: { edges: [] } } };
  });
  t.after(restoreFetch);

  const appleUrl = await resolveStreamingPageUrl('Apple TV+', {
    id: 'tmdb-tv-95396',
    title: 'Ruptura',
    originalTitle: 'Severance',
    year: 2022,
    kind: 'Série',
  });

  assert.deepEqual(seenQueries, ['Ruptura', 'Severance']);
  assert.equal(appleUrl, 'https://tv.apple.com/br/show/umc.cmc.1srk2goyh2q2zdxcx605w8vtx');

  const homepageFallback = await resolveStreamingPageUrl('Netflix', {
    id: 'tmdb-tv-999999',
    title: 'Obra Original',
    homepage: 'https://www.netflix.com/title/80057281',
  });
  assert.equal(homepageFallback, 'https://www.netflix.com/title/80057281');
});

test('openStreamingService no celular (Android/iOS) abre App Link / Universal Link direto na página da obra', async (t) => {
  clearStreamingLinksCache();
  openedNativeUrls.length = 0;

  const restoreFetch = mockJustWatchFetch(() => ({
    data: {
      popularTitles: {
        edges: [
          {
            node: {
              objectType: 'MOVIE',
              content: {
                title: 'Vingadores: Endgame',
                originalReleaseYear: 2019,
                externalIds: { tmdbId: '299534' },
              },
              offers: [
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://www.disneyplus.com/browse/entity-b39aa962-be56-4b09-a536-98617031717f',
                  package: { clearName: 'Disney Plus' },
                },
              ],
            },
          },
        ],
      },
    },
  }));
  t.after(restoreFetch);

  const target = {
    id: 'tmdb-movie-299534',
    title: 'Vingadores: Ultimato',
    year: 2019,
    kind: 'Filme' as const,
  };

  currentPlatform = 'android';
  await openStreamingService('Disney+', target.title, target);

  currentPlatform = 'ios';
  await openStreamingService('Disney+', target.title, target);

  assert.deepEqual(openedNativeUrls, [
    'https://www.disneyplus.com/browse/entity-b39aa962-be56-4b09-a536-98617031717f',
    'https://www.disneyplus.com/browse/entity-b39aa962-be56-4b09-a536-98617031717f',
  ]);
});

test('openStreamingService no celular usa fallback de busca (e não home vazia) quando não há página direta', async (t) => {
  clearStreamingLinksCache();
  openedNativeUrls.length = 0;

  const restoreFetch = mockJustWatchFetch(() => ({
    data: { popularTitles: { edges: [] } },
  }));
  t.after(restoreFetch);

  currentPlatform = 'android';
  await openStreamingService('Disney+', 'Filme Inexistente', {
    id: 'tmdb-movie-1',
    title: 'Filme Inexistente',
    kind: 'Filme',
  });
  await openStreamingService('Netflix', 'Filme Inexistente', {
    id: 'tmdb-movie-2',
    title: 'Filme Inexistente',
    kind: 'Filme',
  });

  assert.deepEqual(openedNativeUrls, [
    'https://www.disneyplus.com/search',
    'nflx://www.netflix.com/search?q=Filme%20Inexistente',
  ]);
});

test('openStreamingService na web abre sincronamente a página da obra quando já pré-carregada', async (t) => {
  clearStreamingLinksCache();
  const openedWebCalls: [string, string | undefined, string | undefined][] = [];

  const restoreFetch = mockJustWatchFetch(() => ({
    data: {
      popularTitles: {
        edges: [
          {
            node: {
              objectType: 'MOVIE',
              content: {
                title: 'Vingadores: Endgame',
                originalReleaseYear: 2019,
                externalIds: { tmdbId: '299534' },
              },
              offers: [
                {
                  monetizationType: 'FLATRATE',
                  standardWebURL: 'https://www.disneyplus.com/browse/entity-b39aa962-be56-4b09-a536-98617031717f',
                  package: { clearName: 'Disney Plus' },
                },
              ],
            },
          },
        ],
      },
    },
  }));
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    open: (url: string, target?: string, features?: string) => {
      openedWebCalls.push([url, target, features]);
      return null;
    },
  };
  t.after(() => {
    restoreFetch();
    (globalThis as { window?: unknown }).window = previousWindow;
    currentPlatform = 'android';
  });

  const target = {
    id: 'tmdb-movie-299534',
    title: 'Vingadores: Ultimato',
    year: 2019,
    kind: 'Filme' as const,
  };

  await prefetchStreamingPageUrls(target);
  currentPlatform = 'web';
  await openStreamingService('Disney+', target.title, target);

  assert.deepEqual(openedWebCalls, [
    [
      'https://www.disneyplus.com/browse/entity-b39aa962-be56-4b09-a536-98617031717f',
      '_blank',
      'noopener,noreferrer',
    ],
  ]);
});
