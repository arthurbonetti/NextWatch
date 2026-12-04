import type { MediaTitle } from '../../types/media.ts';

export function mediaFixture(id: string, overrides: Partial<MediaTitle> = {}): MediaTitle {
  return {
    id, title: id, kind: 'Filme', duration: '100 min', year: 2025, genres: ['Drama'],
    services: ['Netflix'], imdbRating: '8.0', synopsis: 'Sinopse', color: '#123456',
    icon: 'movie', ...overrides,
  };
}
