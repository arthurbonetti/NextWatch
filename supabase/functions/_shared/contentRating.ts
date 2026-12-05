type TmdbRatingsResponse = {
  results?: {
    iso_3166_1?: string;
    rating?: string;
    release_dates?: { certification?: string }[];
  }[];
};

export function getBrazilianContentRating(response: TmdbRatingsResponse): number | null {
  let highest: number | null = null;
  for (const entry of response.results ?? []) {
    if (entry.iso_3166_1 !== 'BR') continue;
    const values = entry.release_dates?.map((release) => release.certification) ?? [entry.rating];
    for (const value of values) {
      const normalized = value?.trim().toUpperCase();
      const age = normalized === 'L' || normalized === 'LIVRE'
        ? 0
        : /^(?:A\s*)?(6|10|12|14|16|18)\+?$/.exec(normalized ?? '')?.[1];
      if (age !== undefined) highest = Math.max(highest ?? 0, Number(age));
    }
  }
  return highest;
}
