const SERVICE_PREPOSITIONS: Record<string, 'na' | 'no'> = {
  'Prime Video': 'no',
  'Disney+': 'no',
  'Apple TV+': 'no',
  Globoplay: 'no',
  'Paramount+': 'no',
  Netflix: 'na',
  Max: 'na',
  Crunchyroll: 'na',
  'Claro tv+': 'na',
};

/** Formata o rótulo do CTA fixo de streaming na tela de detalhes. */
export function formatWatchFooterLabel({
  hasMultipleWatchOptions,
  primaryWatchService,
  hasSingleSubscribedService,
}: {
  hasMultipleWatchOptions: boolean;
  primaryWatchService: string | null;
  hasSingleSubscribedService: boolean;
}): string {
  if (hasMultipleWatchOptions) {
    return 'Escolher streaming';
  }
  if (!primaryWatchService) {
    return 'Buscar onde assistir';
  }
  if (hasSingleSubscribedService) {
    const preposition = SERVICE_PREPOSITIONS[primaryWatchService];
    if (preposition) {
      return `Assistir ${preposition} ${primaryWatchService}`;
    }
  }
  return `Abrir ${primaryWatchService}`;
}

/**
 * Calcula se a seção "Onde assistir" está suficientemente visível na área útil da tela.
 * Retorna `null` enquanto as medições iniciais de layout ainda não estão completas.
 */
export function isStreamingSectionVisible({
  scrollY,
  sectionTop,
  sectionHeight,
  viewportHeight,
  topObstructionHeight,
}: {
  scrollY: number;
  sectionTop: number;
  sectionHeight: number;
  viewportHeight: number;
  topObstructionHeight: number;
}): boolean | null {
  'worklet';
  if (sectionHeight <= 0 || sectionTop < 0 || viewportHeight <= 0) {
    return null;
  }
  const visibleTop = sectionTop - scrollY;
  const visibleBottom = visibleTop + sectionHeight;
  const effectiveTop = Math.max(visibleTop, topObstructionHeight);
  const effectiveBottom = Math.min(visibleBottom, viewportHeight);
  const visibleHeight = effectiveBottom - effectiveTop;
  const threshold = Math.min(28, sectionHeight * 0.35);
  return visibleHeight >= threshold;
}
