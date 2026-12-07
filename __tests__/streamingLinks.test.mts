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

test('normalizeStreamingOfferUrl desembrulha afiliados, normaliza URLs de obra e bloqueia URLs de reprodução e hosts inválidos', () => {
  assert.equal(
    normalizeStreamingOfferUrl(
      'https://crunchyroll.pxf.io/xk92Nv?u=https%3A%2F%2Fwww.crunchyroll.com%2Fseries%2FGRDV0019R%2Fjujutsu-kaisen&subId3=justappsvod',
      'Crunchyroll',
    ),
    'https://www.crunchyroll.com/series/GRDV0019R/jujutsu-kaisen',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://beta.crunchyroll.com/series/GY5P48XEY/demon-slayer-kimetsu-no-yaiba?srsltid=123',
      'Crunchyroll',
    ),
    'https://www.crunchyroll.com/series/GY5P48XEY/demon-slayer-kimetsu-no-yaiba',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://crunchyroll.pxf.io/xk92Nv?u=https%3A%2F%2Fwww.crunchyroll.com%2Fwatch%2FGE00380778ES419&subId3=justappsvod',
      'Crunchyroll',
    ),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl('https://www.crunchyroll.com/one-piece', 'Crunchyroll'),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl('https://globoplay.globo.com/v/13763316', 'Globoplay'),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl('https://globoplay.globo.com/os-outros/t/vbN21h5xX1?utm=jw', 'Globoplay'),
    'https://globoplay.globo.com/os-outros/t/vbN21h5xX1/',
  );

  assert.equal(
    normalizeStreamingOfferUrl('https://globoplay.globo.com/angel-de-verdades-secretas/vc/FPDKP2SWPB', 'Globoplay'),
    'https://globoplay.globo.com/angel-de-verdades-secretas/vc/FPDKP2SWPB/',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://play.hbomax.com/video/watch/c07ae042-082e-4b53-ba86-b6ac5e3004db?utm_source=universal_search',
      'Max',
    ),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://www.hbomax.com/au/en/show/4ffd33c9-e0d6-4cd6-bd13-34c266c79be0/s1/e1-pilot/a4c77a14-d711-440f-9907-0afc17f0e2a9',
      'Max',
    ),
    'https://play.hbomax.com/show/4ffd33c9-e0d6-4cd6-bd13-34c266c79be0',
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://app.primevideo.com/watch?gti=amzn1.dv.gti.123&time=0&autoplay=1',
      'Prime Video',
    ),
    'https://app.primevideo.com/detail?gti=amzn1.dv.gti.123',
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
      'https://tv.apple.com/br/episode/piloto/umc.cmc.abc123',
      'Apple TV+',
    ),
    null,
  );

  assert.equal(
    normalizeStreamingOfferUrl(
      'https://tv.apple.com/br/movie/bacurau/umc.cmc.ikfsyuxi1ocdzh6dps888y3u?ct=app_tv&playableId=tvs.sbd.9001%3A1489381382',
      'Apple TV+',
    ),
    'https://tv.apple.com/br/movie/bacurau/umc.cmc.ikfsyuxi1ocdzh6dps888y3u?ct=app_tv',
  );

  assert.equal(normalizeStreamingOfferUrl('https://www.netflix.com/watch/999', 'Netflix'), null);
  assert.equal(normalizeStreamingOfferUrl('https://www.disneyplus.com/play/96c09556', 'Disney+'), null);
  assert.equal(normalizeStreamingOfferUrl('https://www.disneyplus.com/video/96c09556', 'Disney+'), null);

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

function mockRoutedFetch(
  routes: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return routes(url, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = originalFetch;
  };
}

test('Globoplay /v/ resolve para a página da obra via Jarvis e cai para busca quando falha (web e app)', async (t) => {
  clearStreamingLinksCache();
  openedNativeUrls.length = 0;
  const openedWebCalls: string[] = [];
  let jarvisShouldFail = false;

  const restoreFetch = mockRoutedFetch((url, init) => {
    if (url.includes('apis.justwatch.com')) {
      return new Response(
        JSON.stringify({
          data: {
            popularTitles: {
              edges: [
                {
                  node: {
                    objectType: 'SHOW',
                    content: {
                      title: 'Justiça 2',
                      originalReleaseYear: 2024,
                      externalIds: { tmdbId: '250001' },
                    },
                    offers: [
                      {
                        monetizationType: 'FLATRATE',
                        standardWebURL: 'https://globoplay.globo.com/v/12420088',
                        package: { clearName: 'Globoplay' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('cloud-jarvis.globo.com')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { variables?: { id?: string } };
      assert.equal(body.variables?.id, '12420088');
      if (jarvisShouldFail) {
        return new Response('Unauthorized', { status: 401 });
      }
      return new Response(
        JSON.stringify({
          data: {
            video: {
              title: { url: '/justica-por-elas/t/QT5wkHVTMW' },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('{}', { status: 404 });
  });

  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    open: (url: string) => {
      openedWebCalls.push(url);
      return { opener: null, location: { replace: (dest: string) => openedWebCalls.push(`replace:${dest}`) } };
    },
  };
  t.after(() => {
    restoreFetch();
    (globalThis as { window?: unknown }).window = previousWindow;
    currentPlatform = 'android';
  });

  const target = {
    id: 'tmdb-tv-250001',
    title: 'Justiça 2',
    year: 2024,
    kind: 'Série' as const,
  };

  currentPlatform = 'android';
  await openStreamingService('Globoplay', target.title, target);
  currentPlatform = 'web';
  await openStreamingService('Globoplay', target.title, target);

  assert.deepEqual(openedNativeUrls, ['https://globoplay.globo.com/justica-por-elas/t/QT5wkHVTMW/']);
  assert.deepEqual(openedWebCalls, ['https://globoplay.globo.com/justica-por-elas/t/QT5wkHVTMW/']);

  clearStreamingLinksCache();
  openedNativeUrls.length = 0;
  openedWebCalls.length = 0;
  jarvisShouldFail = true;

  currentPlatform = 'android';
  await openStreamingService('Globoplay', target.title, target);
  currentPlatform = 'web';
  await openStreamingService('Globoplay', target.title, target);

  assert.deepEqual(openedNativeUrls, ['https://globoplay.globo.com/busca/?q=Justi%C3%A7a%202']);
  assert.deepEqual(openedWebCalls, ['', 'replace:https://globoplay.globo.com/busca/?q=Justi%C3%A7a%202']);
});

test('Crunchyroll /watch/ resolve para /series/ (sem confundir spin-off) e cai para busca quando indisponível', async (t) => {
  clearStreamingLinksCache();
  openedNativeUrls.length = 0;
  const openedWebCalls: string[] = [];
  let allowAnimeSeries = true;

  const restoreFetch = mockRoutedFetch((url) => {
    if (url.includes('apis.justwatch.com')) {
      return new Response(
        JSON.stringify({
          data: {
            popularTitles: {
              edges: [
                {
                  node: {
                    objectType: 'SHOW',
                    content: {
                      title: 'Chainsaw Man',
                      originalReleaseYear: 2022,
                      externalIds: { tmdbId: '114410' },
                    },
                    offers: [
                      {
                        monetizationType: 'FLATRATE',
                        standardWebURL:
                          'https://crunchyroll.pxf.io/xk92Nv?u=https%3A%2F%2Fwww.crunchyroll.com%2Fwatch%2FGE00199446PLPL&subId3=justappsvod',
                        package: { clearName: 'Crunchyroll' },
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('kitsu.io')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                canonicalTitle: 'Chainsaw Man: Reze Arc',
                startDate: '2025-09-19',
                subtype: 'movie',
              },
              relationships: {
                streamingLinks: { data: [{ id: 'movie-link' }] },
              },
            },
            ...(allowAnimeSeries
              ? [
                  {
                    attributes: {
                      canonicalTitle: 'Chainsaw Man',
                      startDate: '2022-10-12',
                      subtype: 'TV',
                    },
                    relationships: {
                      streamingLinks: { data: [{ id: 'tv-link' }] },
                    },
                  },
                ]
              : []),
          ],
          included: [
            {
              id: 'movie-link',
              type: 'streamingLinks',
              attributes: { url: 'https://www.crunchyroll.com/series/GNVHKN92K/chainsaw-man-the-movie' },
            },
            {
              id: 'tv-link',
              type: 'streamingLinks',
              attributes: { url: 'https://beta.crunchyroll.com/series/GVDHX8QNW/chainsaw-man' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('graphql.anilist.co')) {
      return new Response(JSON.stringify({ data: { Page: { media: [] } } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('{}', { status: 404 });
  });

  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    open: (url: string) => {
      openedWebCalls.push(url);
      return { opener: null, location: { replace: (dest: string) => openedWebCalls.push(`replace:${dest}`) } };
    },
  };
  t.after(() => {
    restoreFetch();
    (globalThis as { window?: unknown }).window = previousWindow;
    currentPlatform = 'android';
  });

  const target = {
    id: 'tmdb-tv-114410',
    title: 'Chainsaw Man',
    year: 2022,
    kind: 'Anime' as const,
  };

  currentPlatform = 'android';
  await openStreamingService('Crunchyroll', target.title, target);
  currentPlatform = 'web';
  await openStreamingService('Crunchyroll', target.title, target);

  assert.deepEqual(openedNativeUrls, ['https://www.crunchyroll.com/series/GVDHX8QNW/chainsaw-man']);
  assert.deepEqual(openedWebCalls, ['https://www.crunchyroll.com/series/GVDHX8QNW/chainsaw-man']);

  clearStreamingLinksCache();
  openedNativeUrls.length = 0;
  openedWebCalls.length = 0;
  allowAnimeSeries = false;

  currentPlatform = 'android';
  await openStreamingService('Crunchyroll', target.title, target);
  currentPlatform = 'web';
  await openStreamingService('Crunchyroll', target.title, target);

  assert.deepEqual(openedNativeUrls, ['https://www.crunchyroll.com/search?q=Chainsaw%20Man']);
  assert.deepEqual(openedWebCalls, ['', 'replace:https://www.crunchyroll.com/search?q=Chainsaw%20Man']);
});

test('Max /video/watch/ resolve para /show/ somente quando o UUID do episódio bate e ignora homepage de reprodução', async (t) => {
  clearStreamingLinksCache();
  let matchingEpisodeUuid = true;

  const restoreFetch = mockRoutedFetch((url) => {
    if (url.includes('apis.justwatch.com')) {
      const brEp = 'c07ae042-082e-4b53-ba86-b6ac5e3004db';
      const auEp = matchingEpisodeUuid ? brEp : '22137955-7f8d-440d-ab15-5dac13e494d8';
      return new Response(
        JSON.stringify({
          data: {
            popularTitles: {
              edges: [
                {
                  node: {
                    objectType: 'SHOW',
                    content: {
                      title: 'The Last of Us',
                      originalReleaseYear: 2023,
                      externalIds: { tmdbId: '100088' },
                    },
                    offers: [
                      {
                        monetizationType: 'FLATRATE',
                        standardWebURL: `https://play.hbomax.com/video/watch/${brEp}?utm_source=universal_search`,
                        package: { clearName: 'HBO Max' },
                      },
                    ],
                    auOffers: [
                      {
                        standardWebURL: `https://www.hbomax.com/au/en/show/93ba22b1-833e-47ba-ae94-8ee7b9eefa9a/s1/e1-pilot/${auEp}`,
                        package: { clearName: 'HBO Max' },
                      },
                    ],
                    gbOffers: [],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('{}', { status: 404 });
  });
  t.after(restoreFetch);

  const matched = await resolveStreamingPageUrl('Max', {
    id: 'tmdb-tv-100088',
    title: 'The Last of Us',
    year: 2023,
    kind: 'Série',
  });
  assert.equal(matched, 'https://play.hbomax.com/show/93ba22b1-833e-47ba-ae94-8ee7b9eefa9a');

  clearStreamingLinksCache();
  matchingEpisodeUuid = false;
  const mismatched = await resolveStreamingPageUrl('Max', {
    id: 'tmdb-tv-100088',
    title: 'The Last of Us',
    year: 2023,
    kind: 'Série',
  });
  assert.equal(mismatched, null);

  const globoPlaybackHomepage = await resolveStreamingPageUrl('Globoplay', {
    id: 'tmdb-tv-999998',
    title: 'Novela Teste',
    homepage: 'https://globoplay.globo.com/v/123456',
  });
  assert.equal(globoPlaybackHomepage, null);

  const crunchyPlaybackHomepage = await resolveStreamingPageUrl('Crunchyroll', {
    id: 'tmdb-tv-999997',
    title: 'Anime Teste',
    homepage: 'https://www.crunchyroll.com/watch/G123456',
  });
  assert.equal(crunchyPlaybackHomepage, null);
});
