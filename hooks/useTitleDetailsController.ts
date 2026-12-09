import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Share } from 'react-native';

import {
  formatAverageRating,
  getMetacriticScore,
  getConfirmedTitleServices,
  isSerialTitle as checkIsSerialTitle,
} from '@/constants/catalog';
import { useAuth } from '@/contexts/AuthContext';
import {
  useCatalog,
  useSeasonEpisodes,
  useTitleById,
  useTitleDetails,
} from '@/hooks/useCatalog';
import { useContentRating } from '@/hooks/useContentRating';
import { useMyList } from '@/hooks/useMyList';
import { usePersonalRating } from '@/hooks/usePersonalRating';
import { useSeriesProgress } from '@/hooks/useSeriesProgress';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { useTitleRatingSummary } from '@/hooks/useTitleRatingSummary';
import type { MediaTitle } from '@/types/media';
import { formatCount } from '@/utils/format';
import {
  triggerLightImpactHaptic,
  triggerSelectionHaptic,
  triggerSuccessHaptic,
} from '@/utils/haptics';
import { openStreamingService, prefetchStreamingLinks, searchWhereToWatch } from '@/utils/linking';
import { hasWatchedAnyPart } from '@/utils/watchedProgress';
import { extractYouTubeVideoId, buildYouTubeWatchUrl } from '@/utils/youtube';

/**
 * Encapsula a resolução de título, detalhes ricos, episódios, progresso, lista salva,
 * assinaturas e ações com feedback háptico para a tela de detalhes (`app/title/[id].tsx`).
 */
export function useTitleDetailsController(rawId: string | string[] | undefined) {
  const { user, token, authReady, isPasswordRecovery } = useAuth();
  const { findTitle } = useCatalog();
  const { effectiveRating } = useContentRating();
  const unrestricted = effectiveRating === 18;
  const { isSaved, toggleSavedTitle, findSavedTitle, storageReady } = useMyList();
  const { subscriptions } = useSubscriptions();

  const normalizedId = Array.isArray(rawId) ? rawId[0] ?? '' : rawId ?? '';
  const [savedSnapshot, setSavedSnapshot] = useState<MediaTitle | null>(null);

  const allowedSnapshot = unrestricted && savedSnapshot?.id === normalizedId ? savedSnapshot : undefined;
  const liveTitle = normalizedId
    ? (findTitle(normalizedId) ?? (unrestricted ? findSavedTitle(normalizedId) : undefined))
    : undefined;
  const titleByIdQuery = useTitleById(
    normalizedId,
    Boolean(normalizedId && !liveTitle && !allowedSnapshot),
  );
  const fallbackTitle = titleByIdQuery.data ?? undefined;
  const title =
    liveTitle ?? allowedSnapshot ?? fallbackTitle;
  const resolvingFallback = Boolean(
    normalizedId && !title && (titleByIdQuery.isPending || titleByIdQuery.isFetching),
  );
  const saved = title ? isSaved(title.id) : false;

  const [seasonSelection, setSeasonSelection] = useState<{
    titleId: string;
    seasonNumber: number | null;
  }>({ titleId: '', seasonNumber: null });
  const [synopsisExpanded, setSynopsisExpanded] = useState(false);
  const [ratingInfoVisible, setRatingInfoVisible] = useState(false);
  const [personalRatingVisible, setPersonalRatingVisible] = useState(false);
  const [trailerTitleId, setTrailerTitleId] = useState<string | null>(null);
  const [streamingDrawerOpen, setStreamingDrawerOpen] = useState(false);
  const drawNonceRef = useRef(0);

  const seriesProgress = useSeriesProgress(user?.id ?? null, title?.id ?? '', token);
  const personalRating = usePersonalRating(user?.id ?? null, title?.id ?? '');
  const userRatingSummaryQuery = useTitleRatingSummary(title?.id ?? '');

  const {
    details: richDetails,
    cachedDuration,
    isLoading: loadingRichDetails,
    error: richDetailsError,
    refetch: refetchRichDetails,
  } = useTitleDetails(title);

  const titleId = title?.id ?? '';
  const richSeasons = richDetails?.seasons;
  const expandedSeason = useMemo(() => {
    if (!titleId) return null;
    if (seasonSelection.titleId === titleId) {
      return seasonSelection.seasonNumber;
    }
    if (richSeasons && richSeasons.length === 1) {
      return richSeasons[0]!.seasonNumber;
    }
    return null;
  }, [richSeasons, seasonSelection.seasonNumber, seasonSelection.titleId, titleId]);

  const isSerialTitle = title ? checkIsSerialTitle(title) : false;

  const {
    episodesBySeason,
    isLoading: loadingActiveSeasonEpisodes,
    error: activeSeasonError,
    refetch: refetchSeasonEpisodes,
  } = useSeasonEpisodes(titleId, expandedSeason, isSerialTitle, richSeasons);

  const seasonEpisodesError = expandedSeason !== null ? activeSeasonError : null;
  const loadingSeasonNumber =
    expandedSeason !== null && isSerialTitle && loadingActiveSeasonEpisodes
      ? expandedSeason
      : null;

  const activeProviderNames = useMemo(
    () => new Set(subscriptions.filter((sub) => sub.active).map((sub) => sub.provider)),
    [subscriptions],
  );

  const allServices = useMemo(
    () => richDetails?.providers ?? (title ? getConfirmedTitleServices(title) : []),
    [richDetails?.providers, title],
  );

  const subscribedServices = useMemo(
    () => allServices.filter((service) => activeProviderNames.has(service)),
    [activeProviderNames, allServices],
  );

  const watchOptions = subscribedServices.length > 0 ? subscribedServices : allServices;
  const hasMultipleWatchOptions = watchOptions.length > 1;
  const hasSingleSubscribedService = subscribedServices.length === 1;
  const primaryWatchService = watchOptions[0] ?? null;

  const rawDuration = (richDetails?.duration || cachedDuration || title?.duration)?.trim();
  const safeDuration = rawDuration && rawDuration !== 'Duração não informada' && rawDuration !== title?.kind
    ? rawDuration
    : '';

  const metacritic = title ? getMetacriticScore(title) : null;
  const voteCount = richDetails?.voteCount ?? title?.voteCount ?? null;
  const formattedVotes =
    typeof voteCount === 'number' && voteCount > 0 ? formatCount(voteCount) : null;
  const synopsisText = title
    ? title.synopsis.trim() || 'Sinopse indisponível para este título no momento.'
    : '';
  // shortcut: reuses season 0 / ep 1 in user_series_progress for direct watched marks (movies & roulette)
  const titleMarkedWatched = Boolean(title && seriesProgress.isTitleMarkedWatched);
  const canRate = useMemo(
    () =>
      Boolean(
        title &&
          hasWatchedAnyPart({
            isSerial: isSerialTitle,
            progressMap: seriesProgress.progressMap,
          }),
      ),
    [isSerialTitle, seriesProgress.progressMap, title],
  );
  const watchRequirementHint = isSerialTitle
    ? 'Marque a obra ou um episódio como assistido para avaliar.'
    : 'Marque o filme como assistido para avaliar.';

  const handleToggleExpandSeason = useCallback(
    (seasonNumber: number) => {
      if (!titleId) return;
      setSeasonSelection({
        titleId,
        seasonNumber: expandedSeason === seasonNumber ? null : seasonNumber,
      });
    },
    [expandedSeason, titleId],
  );

  const handleRetrySeasonEpisodes = useCallback(
    (seasonNumber: number) => {
      if (!titleId) return;
      setSeasonSelection({ titleId, seasonNumber });
      void refetchSeasonEpisodes();
    },
    [refetchSeasonEpisodes, titleId],
  );

  const handleRetryRichDetails = useCallback(() => {
    void refetchRichDetails();
  }, [refetchRichDetails]);

  const handleToggleEpisode = useCallback(
    (seasonNumber: number, episodeNumber: number) => {
      if (!titleId) return;
      seriesProgress.toggleEpisode(seasonNumber, episodeNumber);
    },
    [seriesProgress, titleId],
  );

  const handleToggleSeason = useCallback(
    (seasonNumber: number, episodeCount: number, episodeNumbers?: number[]) => {
      if (!titleId) return;
      seriesProgress.toggleSeason(seasonNumber, episodeCount, episodeNumbers);
    },
    [seriesProgress, titleId],
  );

  const handleToggleTitleWatched = useCallback(() => {
    if (!title) return;
    if (titleMarkedWatched) {
      triggerSelectionHaptic();
    } else {
      triggerSuccessHaptic();
    }
    const nextCompleted = !titleMarkedWatched;
    seriesProgress.setTitleWatched(nextCompleted);
  }, [seriesProgress, title, titleMarkedWatched]);

  const handleToggleSaved = useCallback(() => {
    if (!title) return;
    const nextSaved = !saved;
    if (nextSaved) {
      triggerLightImpactHaptic();
    } else {
      triggerSelectionHaptic();
    }
    setSavedSnapshot(title);
    toggleSavedTitle(title);
  }, [saved, title, toggleSavedTitle]);

  const handleShare = useCallback(() => {
    if (!title) return;
    triggerSelectionHaptic();
    const ratingText = formatAverageRating(title);
    const videoId = extractYouTubeVideoId(richDetails?.trailerUrl);
    const trailerLink = videoId ? buildYouTubeWatchUrl(videoId) : (richDetails?.trailerUrl ?? null);
    const baseMessage = `Estou pensando em assistir ${title.title} (${title.year}) — ${ratingText}★ no NextWatch!`;
    const message = trailerLink ? `${baseMessage}\nTrailer: ${trailerLink}` : baseMessage;
    void Share.share({
      message,
      title: title.title,
    }).catch(() => {});
  }, [richDetails?.trailerUrl, title]);

  const trailerVisible = Boolean(titleId && trailerTitleId === titleId);

  const handleWatchTrailer = useCallback(() => {
    if (!richDetails?.trailerUrl) return;
    triggerSelectionHaptic();
    if (extractYouTubeVideoId(richDetails.trailerUrl)) {
      setTrailerTitleId(titleId);
      return;
    }
    void Linking.openURL(richDetails.trailerUrl).catch(() => {});
  }, [richDetails?.trailerUrl, titleId]);

  const handleCloseTrailer = useCallback(() => {
    setTrailerTitleId(null);
  }, []);

  useEffect(() => {
    if (!title) return;
    prefetchStreamingLinks({
      id: title.id,
      title: title.title,
      originalTitle: title.originalTitle,
      year: title.year,
      kind: title.kind,
      homepage: richDetails?.homepage ?? null,
    });
  }, [richDetails?.homepage, title]);

  const handleCloseStreamingDrawer = useCallback(() => {
    setStreamingDrawerOpen(false);
  }, []);

  const handleOpenService = useCallback(
    (serviceName: string) => {
      if (!title) return;
      triggerSelectionHaptic();
      setStreamingDrawerOpen(false);
      void openStreamingService(serviceName, title.title, {
        id: title.id,
        title: title.title,
        originalTitle: title.originalTitle,
        year: title.year,
        kind: title.kind,
        homepage: richDetails?.homepage ?? null,
      });
    },
    [richDetails?.homepage, title],
  );

  const handlePrimaryWatchPress = useCallback(() => {
    if (!title) return;
    if (hasMultipleWatchOptions) {
      triggerSelectionHaptic();
      setStreamingDrawerOpen((prev) => !prev);
      return;
    }
    if (primaryWatchService) {
      handleOpenService(primaryWatchService);
      return;
    }
    void searchWhereToWatch(title.title, title.year);
  }, [handleOpenService, hasMultipleWatchOptions, primaryWatchService, title]);

  const handlePressGenre = useCallback(
    (genre: string) => {
      if (!title) return;
      triggerSelectionHaptic();
      drawNonceRef.current += 1;
      router.navigate({
        pathname: '/(tabs)',
        params: {
          drawGenre: genre,
          drawKind: title.kind,
          drawNonce: `${title.id}-${drawNonceRef.current}`,
        },
      });
    },
    [title],
  );

  const handleDrawSimilar = useCallback(() => {
    if (!title) return;
    triggerSelectionHaptic();
    drawNonceRef.current += 1;
    const primaryGenre = title.genres[0];
    router.navigate({
      pathname: '/(tabs)',
      params: {
        ...(primaryGenre ? { drawGenre: primaryGenre } : {}),
        drawKind: title.kind,
        autoSpin: '1',
        drawNonce: `${title.id}-sim-${drawNonceRef.current}`,
      },
    });
  }, [title]);

  const handleSelectSimilar = useCallback((item: MediaTitle) => {
    triggerSelectionHaptic();
    router.push(`/title/${item.id}`);
  }, []);

  const handleToggleSynopsis = useCallback(() => {
    triggerSelectionHaptic();
    setSynopsisExpanded((prev) => !prev);
  }, []);

  const handleOpenRatingInfo = useCallback(() => {
    triggerSelectionHaptic();
    setRatingInfoVisible(true);
  }, []);

  const handleCloseRatingInfo = useCallback(() => {
    setRatingInfoVisible(false);
  }, []);

  const handleOpenPersonalRating = useCallback(() => {
    if (!canRate && personalRating.rating === null) return;
    triggerSelectionHaptic();
    setPersonalRatingVisible(true);
  }, [canRate, personalRating.rating]);

  const handleClosePersonalRating = useCallback(() => {
    setPersonalRatingVisible(false);
  }, []);

  const handleSavePersonalRating = useCallback(async (rating: number | null) => {
    if (rating !== null && !canRate) return false;
    return personalRating.saveRating(rating);
  }, [canRate, personalRating]);

  return {
    user,
    authReady,
    isPasswordRecovery,
    storageReady,
    resolvingFallback,
    titleLoadError: titleByIdQuery.isError && !titleByIdQuery.isFetching,
    retryTitle: titleByIdQuery.refetch,
    title,
    saved,
    subscriptions,
    seriesProgress,
    richDetails,
    loadingRichDetails,
    richDetailsError,
    isSerialTitle,
    safeDuration,
    metacritic,
    voteCount,
    formattedVotes,
    synopsisText,
    synopsisExpanded,
    ratingInfoVisible,
    personalRatingVisible,
    trailerVisible,
    streamingDrawerOpen,
    titleMarkedWatched,
    allServices,
    watchOptions,
    hasMultipleWatchOptions,
    hasSingleSubscribedService,
    primaryWatchService,
    expandedSeason,
    episodesBySeason,
    loadingSeasonNumber,
    seasonEpisodesError,
    personalRating: personalRating.rating,
    personalRatingReady: personalRating.ready,
    userRatingSummary: userRatingSummaryQuery.summary,
    canRate,
    watchRequirementHint,
    handleToggleExpandSeason,
    handleRetrySeasonEpisodes,
    handleRetryRichDetails,
    handleToggleEpisode,
    handleToggleSeason,
    handleToggleTitleWatched,
    handleToggleSaved,
    handleShare,
    handleWatchTrailer,
    handleCloseTrailer,
    handleOpenService,
    handlePrimaryWatchPress,
    handleCloseStreamingDrawer,
    handlePressGenre,
    handleDrawSimilar,
    handleSelectSimilar,
    handleToggleSynopsis,
    handleOpenRatingInfo,
    handleCloseRatingInfo,
    handleOpenPersonalRating,
    handleClosePersonalRating,
    handleSavePersonalRating,
  };
}
