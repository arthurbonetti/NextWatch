export type HomeTourTargetId =
  | 'topbar-actions'
  | 'stats'
  | 'today'
  | 'tab-bar'
  | 'services'
  | 'hero';

export type HomeTourStepId =
  | 'topbar-actions'
  | 'stats'
  | 'today'
  | 'tab-bar'
  | 'streaming'
  | 'first-draw';

export type HomeTourStage = 'idle' | 'welcome' | HomeTourStepId | 'completed';

export type SpotlightRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ClampedSpotlightRect = SpotlightRect & {
  radius: number;
};

export type TooltipPlacement = 'below' | 'above';

export type HomeTourStepIcon =
  | 'bookmarks'
  | 'insights'
  | 'movie-filter'
  | 'explore'
  | 'subscriptions'
  | 'casino';

export type HomeTourStepDefinition = {
  id: HomeTourStepId;
  stepNumber: number;
  targetId: HomeTourTargetId;
  eyebrow: string;
  title: string;
  description: string;
  icon: HomeTourStepIcon;
  preferredPlacement: TooltipPlacement;
  padding: number;
  borderRadius: number;
  interactive?: 'add-streaming' | 'first-draw';
};

export const HOME_TOUR_STEPS: readonly HomeTourStepDefinition[] = [
  {
    id: 'topbar-actions',
    stepNumber: 1,
    targetId: 'topbar-actions',
    eyebrow: 'PASSO 1 DE 6 · ATALHOS',
    icon: 'bookmarks',
    title: 'Minhas Listas e Perfil',
    description:
      'Salve títulos para assistir depois no ícone de marcador e acesse seu perfil, tema e histórico de sorteios pelo avatar.',
    preferredPlacement: 'below',
    padding: 6,
    borderRadius: 24,
  },
  {
    id: 'stats',
    stepNumber: 2,
    targetId: 'stats',
    eyebrow: 'PASSO 2 DE 6 · PAINEL',
    icon: 'insights',
    title: 'Seu painel em tempo real',
    description:
      'Acompanhe quantos streamings estão ativos, quantos títulos entram no seu catálogo e quantas obras têm nota 6,0+ para a Roleta.',
    preferredPlacement: 'below',
    padding: 6,
    borderRadius: 20,
  },
  {
    id: 'today',
    stepNumber: 3,
    targetId: 'today',
    eyebrow: 'PASSO 3 DE 6 · CURADORIA',
    icon: 'movie-filter',
    title: 'Para assistir hoje',
    description:
      'Os destaques disponíveis nas suas assinaturas aparecem aqui. Toque em qualquer obra para ver sinopse, elenco, trailer e onde assistir.',
    preferredPlacement: 'above',
    padding: 8,
    borderRadius: 18,
  },
  {
    id: 'tab-bar',
    stepNumber: 4,
    targetId: 'tab-bar',
    eyebrow: 'PASSO 4 DE 6 · NAVEGAÇÃO',
    icon: 'explore',
    title: 'Navegue pelo NextWatch',
    description:
      'Alterne entre Início, Explorar (para buscar e filtrar filmes, séries e animes) e Perfil para gerenciar conta, tema e assinaturas.',
    preferredPlacement: 'above',
    padding: 6,
    borderRadius: 30,
  },
  {
    id: 'streaming',
    stepNumber: 5,
    targetId: 'services',
    eyebrow: 'PASSO 5 DE 6 · STREAMINGS',
    icon: 'subscriptions',
    title: 'Adicione seu primeiro streaming',
    description:
      'Escolha um serviço que você assina para liberar o catálogo na Roleta e acompanhar seus gastos mensais.',
    preferredPlacement: 'below',
    padding: 8,
    borderRadius: 18,
    interactive: 'add-streaming',
  },
  {
    id: 'first-draw',
    stepNumber: 6,
    targetId: 'hero',
    eyebrow: 'PASSO 6 DE 6 · PRIMEIRO SORTEIO',
    icon: 'casino',
    title: 'Faça seu primeiro sorteio',
    description:
      'Tudo pronto! Gire a Roleta para descobrir um filme, série ou anime com nota 6,0+ disponível nos seus streamings.',
    preferredPlacement: 'below',
    padding: 6,
    borderRadius: 24,
    interactive: 'first-draw',
  },
];

const VIEWPORT_EDGE_MARGIN = 4;
const TOOLTIP_ARROW_WIDTH = 16;
const TOOLTIP_ARROW_HALF = TOOLTIP_ARROW_WIDTH / 2;
const TOOLTIP_ARROW_EDGE_INSET = 22;
const DEFAULT_TOOLTIP_GAP = 14;
const DEFAULT_HORIZONTAL_MARGIN = 16;

/**
 * Retorna a definição da etapa atual do tour ou null fora dos passos com spotlight.
 */
export function getHomeTourStep(stage: HomeTourStage): HomeTourStepDefinition | null {
  return HOME_TOUR_STEPS.find((step) => step.id === stage) ?? null;
}

/**
 * Avança para o próximo estágio do tour de boas-vindas na Home.
 */
export function getNextHomeTourStage(stage: HomeTourStage): HomeTourStage {
  if (stage === 'idle') return 'welcome';
  if (stage === 'welcome') return HOME_TOUR_STEPS[0]!.id;
  if (stage === 'completed') return 'idle';

  const currentIndex = HOME_TOUR_STEPS.findIndex((step) => step.id === stage);
  if (currentIndex === -1) return 'idle';
  const nextStep = HOME_TOUR_STEPS[currentIndex + 1];
  return nextStep ? nextStep.id : 'completed';
}

/**
 * Retrocede para o estágio anterior do tour de boas-vindas na Home.
 */
export function getPreviousHomeTourStage(stage: HomeTourStage): HomeTourStage {
  if (stage === 'idle' || stage === 'welcome') return 'idle';
  if (stage === 'completed') return HOME_TOUR_STEPS[HOME_TOUR_STEPS.length - 1]!.id;

  const currentIndex = HOME_TOUR_STEPS.findIndex((step) => step.id === stage);
  if (currentIndex <= 0) return 'welcome';
  return HOME_TOUR_STEPS[currentIndex - 1]!.id;
}

/**
 * Aplica padding e limita as bordas do recorte ao viewport, arredondando para inteiros
 * para evitar frestas subpixel entre os quadrantes do scrim.
 */
export function clampSpotlightRect(
  raw: SpotlightRect,
  padding: number,
  borderRadius: number,
  viewport: { width: number; height: number },
): ClampedSpotlightRect {
  const maxRight = Math.max(VIEWPORT_EDGE_MARGIN, Math.round(viewport.width) - VIEWPORT_EDGE_MARGIN);
  const maxBottom = Math.max(VIEWPORT_EDGE_MARGIN, Math.round(viewport.height) - VIEWPORT_EDGE_MARGIN);

  const left = Math.max(VIEWPORT_EDGE_MARGIN, Math.min(maxRight, Math.round(raw.x - padding)));
  const top = Math.max(VIEWPORT_EDGE_MARGIN, Math.min(maxBottom, Math.round(raw.y - padding)));
  const right = Math.max(left, Math.min(maxRight, Math.round(raw.x + raw.width + padding)));
  const bottom = Math.max(top, Math.min(maxBottom, Math.round(raw.y + raw.height + padding)));

  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  const maxRadius = Math.floor(Math.min(width, height) / 2);
  const radius = Math.max(0, Math.min(Math.round(borderRadius), maxRadius));

  return {
    x: left,
    y: top,
    width,
    height,
    radius,
  };
}

/**
 * Calcula posição, alinhamento horizontal e seta do tooltip flutuante sem vazar das safe areas.
 */
export function computeTooltipLayout(params: {
  cutout: ClampedSpotlightRect;
  viewport: { width: number; height: number };
  insets: { top: number; bottom: number };
  cardWidth: number;
  cardHeight: number;
  preferredPlacement: TooltipPlacement;
  gap?: number;
  horizontalMargin?: number;
}): {
  placement: TooltipPlacement;
  top: number;
  left: number;
  arrowLeft: number;
  showArrow: boolean;
} {
  const {
    cutout,
    viewport,
    insets,
    cardWidth,
    cardHeight,
    preferredPlacement,
    gap = DEFAULT_TOOLTIP_GAP,
    horizontalMargin = DEFAULT_HORIZONTAL_MARGIN,
  } = params;

  const minTop = insets.top + 12;
  const maxBottom = Math.max(minTop + 1, viewport.height - insets.bottom - 14);
  const maxTop = Math.max(minTop, maxBottom - cardHeight);

  const cutoutBottom = cutout.y + cutout.height;
  const spaceAbove = cutout.y - gap - minTop;
  const spaceBelow = maxBottom - (cutoutBottom + gap);

  let placement: TooltipPlacement = preferredPlacement;
  if (preferredPlacement === 'below') {
    if (spaceBelow < cardHeight && spaceAbove > spaceBelow) {
      placement = 'above';
    }
  } else if (spaceAbove < cardHeight && spaceBelow > spaceAbove) {
    placement = 'below';
  }

  const rawTop =
    placement === 'below' ? cutoutBottom + gap : cutout.y - gap - cardHeight;
  const top = Math.round(Math.max(minTop, Math.min(maxTop, rawTop)));

  const cutoutCenterX = cutout.x + cutout.width / 2;
  const maxLeft = Math.max(horizontalMargin, viewport.width - horizontalMargin - cardWidth);
  const left = Math.round(
    Math.max(horizontalMargin, Math.min(maxLeft, cutoutCenterX - cardWidth / 2)),
  );

  const maxArrowLeft = Math.max(
    TOOLTIP_ARROW_EDGE_INSET,
    cardWidth - TOOLTIP_ARROW_EDGE_INSET - TOOLTIP_ARROW_WIDTH,
  );
  const arrowLeft = Math.round(
    Math.max(
      TOOLTIP_ARROW_EDGE_INSET,
      Math.min(maxArrowLeft, cutoutCenterX - left - TOOLTIP_ARROW_HALF),
    ),
  );

  const showArrow =
    placement === 'below' ? top >= cutoutBottom + 4 : top + cardHeight <= cutout.y - 4;

  return {
    placement,
    top,
    left,
    arrowLeft,
    showArrow,
  };
}

/**
 * Calcula o deslocamento vertical ideal do ScrollView para enquadrar o alvo com folga para o tooltip.
 */
export function computeIdealScrollOffset(params: {
  targetId: HomeTourTargetId;
  sectionY: number;
  sectionHeight: number;
  scrollViewportHeight: number;
  preferredPlacement: TooltipPlacement;
  topOffset?: number;
}): number {
  const {
    targetId,
    sectionY,
    sectionHeight,
    scrollViewportHeight,
    preferredPlacement,
    topOffset = 16,
  } = params;

  if (targetId === 'stats' || targetId === 'hero') {
    return 0;
  }

  if (preferredPlacement === 'below') {
    return Math.max(0, Math.round(sectionY - topOffset));
  }

  const anchorSpace = Math.max(210, scrollViewportHeight - sectionHeight - 132);
  return Math.max(0, Math.round(sectionY - anchorSpace));
}
