# Graph Report - NextWatch  (2026-12-04)

## Corpus Check
- 234 files · ~157,118 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 13 file(s) not represented in the graph (top: (none) 9, .example 1, .zip 1)

## Summary
- 1654 nodes · 5774 edges · 72 communities (67 shown, 5 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 178 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `78323845`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- TitleDetailCard.tsx
- useAuth
- profileRepo.ts
- useThemedStyles
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- app/_layout.tsx
- useRouletteFlow.ts
- useSeriesProgress.ts
- subscriptions.tsx
- tmdb/index.ts
- titleRating.ts
- react-native
- NextWatch
- useTitleDetailsController.ts
- react-native
- offlineStore.ts
- DrawFiltersPhase.tsx
- Prioridade média
- useCatalog.ts
- package.json
- authService.ts
- fetch-tmdb-artwork.mts
- ThemeContext.tsx
- secureStore.ts
- react
- AuthContext.tsx
- scripts
- tsconfig.json
- metro.config.js
- RenewalRemindersModule.kt
- sync-catalog/index.ts
- details.ts
- @supabase/supabase-js
- WatchedTitleCard.tsx
- ref_node_assert
- useExploreCatalog.ts
- renewalReminders.ts
- useHomeWelcomeTour.ts
- hasCatalogBackend
- catalogRepo.ts
- catalog.ts
- catalogSearch.ts
- Subscription
- mappers.ts
- @tanstack/react-query
- client.ts
- passwordRecovery.test.mts
- recoveryService.ts
- auth.ts
- HomeWelcomeTourOverlay.tsx
- DrawRoulettePhase.tsx
- subscriptionForm.ts
- ModalPortal.tsx
- sheetDragGesture.ts
- loadCatalogPayload
- tmdb.test.mts
- subscription.ts
- verifySessionJwt
- progressIndexStore.test.mts
- prepare-recovery-site.mjs
- syncCatalog.test.mts
- android
- themeContrast.test.mts
- react-native-screens@~4.26.0

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 121 edges
2. `useTheme()` - 106 edges
3. `AppText()` - 105 edges
4. `react-native` - 94 edges
5. `react` - 76 edges
6. `Theme` - 60 edges
7. `useAuth()` - 55 edges
8. `Prioridade média` - 49 edges
9. `MediaTitle` - 40 edges
10. `AppIcon()` - 39 edges

## Surprising Connections (you probably didn't know these)
- `Catálogo e Busca` --references--> `searchCatalogTitles()`  [INFERRED]
  README.md → services/tmdb/search.ts
- `Prioridade média` --references--> `RootLayoutShell()`  [INFERRED]
  AUDIT.md → app/_layout.tsx
- `Prioridade média` --references--> `AppIcon()`  [INFERRED]
  AUDIT.md → components/atoms/AppIcon.tsx
- `Prioridade média` --references--> `AppInput()`  [INFERRED]
  AUDIT.md → components/atoms/AppInput.tsx
- `Prioridade baixa` --references--> `NextWatchLogo()`  [INFERRED]
  AUDIT.md → components/atoms/NextWatchLogo.tsx

## Import Cycles
- None detected.

## Communities (72 total, 5 thin omitted)

### Community 0 - "TitleDetailCard.tsx"
Cohesion: 0.10
Nodes (36): AppIcon(), AppIconProps, ensureMaterialFontLoaded(), fontListeners, FontLoadStatus, isMaterialFontReady(), MATERIAL_FONT_FAMILY, notifyFontListeners() (+28 more)

### Community 1 - "useAuth"
Cohesion: 0.12
Nodes (39): createStyles(), LoginScreen(), SHOWCASE_SERVICES, createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), createStyles() (+31 more)

### Community 2 - "profileRepo.ts"
Cohesion: 0.05
Nodes (80): AVATAR_PRESET_IDS, AVATAR_PRESETS, AvatarPresetOption, AvatarPresetSources, getAvatarPresetById(), isAvatarPresetId(), isAvatarType(), PRESET_ID_SET (+72 more)

### Community 3 - "useThemedStyles"
Cohesion: 0.12
Nodes (44): OnboardingLayout(), createStyles(), MyListScreen(), createStyles(), TitleDetailsScreen(), AppText(), BackButton(), BackButtonProps (+36 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (32): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+24 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.14
Nodes (26): EMPTY_SUBSCRIPTIONS, persistSubscriptions(), SubscriptionChange, SubscriptionData, useSubscriptions(), @react-native-async-storage/async-storage, DbSubscriptionRow, deleteSubscription() (+18 more)

### Community 6 - "dependencies"
Cohesion: 0.07
Nodes (28): dependencies, expo-build-properties@~57.0.24, @expo-google-fonts/fraunces@^0.4.1, @expo-google-fonts/plus-jakarta-sans@^0.4.2, expo-haptics@~57.0.3, expo-image@~57.0.5, expo-linear-gradient@~57.0.2, expo-linking@~57.0.14 (+20 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.18
Nodes (22): sanitizeHexColor(), sanitizeTmdbPath(), drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY, generateLocalEntryId(), isPendingInsert(), parseHistoryData() (+14 more)

### Community 8 - "package.json"
Cohesion: 0.15
Nodes (13): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, @types/react@~19.2.4, typescript@~6.0.3 (+5 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.08
Nodes (19): ALLOWED_APPEND_TOKENS, consumeLocalQuota(), consumeSharedQuota(), corsHeaders, DETAIL_PARAMS, DISCOVER_PARAMS, inFlightRequests, l1Cache (+11 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.16
Nodes (17): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+9 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.12
Nodes (29): APP_FONTS, RecoveryLinkGuard(), RootLayout(), RootLayoutShell(), styles, unstable_settings, ModalPortalProvider(), normalizeColorScheme() (+21 more)

### Community 12 - "useRouletteFlow.ts"
Cohesion: 0.16
Nodes (23): getAllGenres(), getDrawGenres(), MIN_DRAW_RATING, useCatalog(), RouletteDeepLinkParams, SpinSession, useRouletteFlow(), fetchRouletteCandidateCount() (+15 more)

### Community 13 - "useSeriesProgress.ts"
Cohesion: 0.11
Nodes (26): useProfileSummary(), UseProfileSummaryOptions, EMPTY_BY_TITLE, EMPTY_IDS, EMPTY_MAP, enqueueLegacyReconcileTask(), legacyReconciledCache, legacyReconciledStorage (+18 more)

### Community 14 - "subscriptions.tsx"
Cohesion: 0.13
Nodes (29): createStyles(), SubscriptionsScreen(), AnimatedModalShell(), AnimatedModalShellProps, createStyles(), ModalSheetScrollView, ModalShellVariant, scrollWrapperStyles (+21 more)

### Community 15 - "tmdb/index.ts"
Cohesion: 0.13
Nodes (32): COVER_COLORS, GENRE_NAMES, MAX_PAGES_PER_ENDPOINT, MAX_SEARCH_QUERY_LENGTH, PROGRESSIVE_BATCH_EMIT_INTERVAL, PROVIDER_ALIASES, REQUEST_CONCURRENCY, REQUEST_TIMEOUT_MS (+24 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.10
Nodes (35): readCachedPersonalRating(), usePersonalRating(), writeCachedPersonalRating(), progressMutationScope(), syncProgressBeforeRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummaries(), useTitleRatingSummary() (+27 more)

### Community 17 - "react-native"
Cohesion: 0.11
Nodes (37): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), HomeScreen() (+29 more)

### Community 18 - "NextWatch"
Cohesion: 0.09
Nodes (21): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil, Build Android (EAS), Catálogo e Busca, Configuração e Instalação (+13 more)

### Community 19 - "useTitleDetailsController.ts"
Cohesion: 0.15
Nodes (28): createStyles(), WatchedTitleCard, getMetacriticScore(), useSeasonEpisodes(), useTitleById(), useTitleDetails(), useSeriesProgress(), useTitleDetailsController() (+20 more)

### Community 20 - "react-native"
Cohesion: 0.13
Nodes (21): AppTextProps, createStyles(), resolveFontFamily(), textStyle, CollapsibleSectionProps, styles, ExpandableBodyProps, ExpandableTextProps (+13 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.06
Nodes (59): progressIndexStore, asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), createVersionedStorage(), readStorageFlag(), Item, Op (+51 more)

### Community 22 - "DrawFiltersPhase.tsx"
Cohesion: 0.11
Nodes (33): BottomFadeScrim(), BottomFadeScrimProps, createStyles(), FilterChip(), FilterChipProps, createStyles(), StreamingChip(), StreamingChipProps (+25 more)

### Community 23 - "Prioridade média"
Cohesion: 0.11
Nodes (32): Prioridade média, DbMyListRow, deleteMyListTitle(), fetchMyList(), fetchMyListPage(), DbSeriesProgressRow, EMPTY_MAP, fetchAllWatchedProgress() (+24 more)

### Community 24 - "useCatalog.ts"
Cohesion: 0.18
Nodes (16): isSerialTitle(), CatalogStatus, EMPTY_EPISODES, EMPTY_STRINGS, EMPTY_TITLES, hasStaleAnimeSeasonDuration(), needsDurationResolution(), useTitleDurationPrefetch() (+8 more)

### Community 25 - "package.json"
Cohesion: 0.08
Nodes (24): allowScripts, unrs-resolver@1.12.2, expo-blur@~57.0.3, expo-constants@~57.0.25, expo-crypto@57.0.4, expo-font@~57.0.4, expo-image-manipulator@~57.0.22, expo-image-picker@~57.0.22 (+16 more)

### Community 26 - "authService.ts"
Cohesion: 0.11
Nodes (35): authAttemptTimestamps, AuthChangeEvent, changeUserPassword(), checkAuthRateLimit(), clearLocalAuthSessionOnly(), formatSupabaseError(), loginWithCredentials(), onAuthStateChange() (+27 more)

### Community 27 - "fetch-tmdb-artwork.mts"
Cohesion: 0.20
Nodes (12): CATALOG, artwork, doubts, findBest(), isBearer, KEY, Match, normalize() (+4 more)

### Community 28 - "ThemeContext.tsx"
Cohesion: 0.10
Nodes (32): AvatarSnapshot, createStyles(), OnboardingAvatarScreen(), createStyles(), OnboardingThemeScreen(), THEME_OPTION_CONFIGS, ThemeMiniPreviewColumn(), ThemeOptionConfig (+24 more)

### Community 29 - "secureStore.ts"
Cohesion: 0.22
Nodes (14): clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), SecureStore, Slot, SupabaseSecureStorage, CHUNK_MAX_BYTES (+6 more)

### Community 30 - "react"
Cohesion: 0.10
Nodes (29): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps (+21 more)

### Community 31 - "AuthContext.tsx"
Cohesion: 0.17
Nodes (25): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), clearAuthSession(), clearPendingHomeTourUserId() (+17 more)

### Community 32 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, android, artwork, ios, lint, prepare:recovery-site, start, start:tunnel (+2 more)

### Community 33 - "tsconfig.json"
Cohesion: 0.20
Nodes (9): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, noEmit, paths, strict, exclude, extends (+1 more)

### Community 34 - "metro.config.js"
Cohesion: 0.25
Nodes (5): config, { getDefaultConfig }, expo@~57.0.33, { withEntitlementsPlist }, expo

### Community 35 - "RenewalRemindersModule.kt"
Cohesion: 0.11
Nodes (4): rearmRenewalAlarms(), RenewalClockReceiver, RenewalDateTrigger, RenewalRemindersModule

### Community 36 - "sync-catalog/index.ts"
Cohesion: 0.08
Nodes (21): authorizeRequest(), CANONICAL_PROVIDERS, CatalogBatchRow, constantTimeEqual(), COVER_COLORS, DateRange, GENRE_NAMES, mapResultToRow() (+13 more)

### Community 37 - "details.ts"
Cohesion: 0.14
Nodes (20): getDevCatalogMetrics(), recordCatalogFetchStart(), buildStaticFallbackCatalog(), fetchAllCatalogForProviders(), getCachedRichTitleDetails(), CatalogFetchResult, CatalogPage, TmdbCatalogBatchCallback (+12 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.16
Nodes (17): DrawResultPhaseProps, WatchedTitleCardProps, root, DrawHistoryEntry, VALID_ACTIONS, areDrawHistoryCardPropsEqual(), areDrawHistoryEntriesEqual(), areMediaTitleCardFieldsEqual() (+9 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.12
Nodes (8): modules, root, session, root, root, storage(), root, storageMap

### Community 41 - "useExploreCatalog.ts"
Cohesion: 0.16
Nodes (19): Auditoria técnica do NextWatch, Evidências e limites, Prioridade baixa, getTitleAverageRating(), useCatalogSearch(), ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter (+11 more)

### Community 42 - "renewalReminders.ts"
Cohesion: 0.14
Nodes (18): initialStatus, NativeRenewalRemindersProvider(), RemindersContext, RemindersContextValue, ReminderStatus, RenewalRemindersProvider(), renewalAccountPrefix(), clearForeignReminders() (+10 more)

### Community 43 - "useHomeWelcomeTour.ts"
Cohesion: 0.17
Nodes (19): TourSectionLayout, useHomeWelcomeTour(), UseHomeWelcomeTourParams, DrawPhase, ClampedSpotlightRect, clampSpotlightRect(), computeIdealScrollOffset(), computeTooltipLayout() (+11 more)

### Community 44 - "hasCatalogBackend"
Cohesion: 0.29
Nodes (21): useTitlesByIds(), createAbortError(), hasCatalogBackend(), isAbortError(), raceWithAbort(), cacheTvTotalEpisodes(), fetchRichTitleDetails(), fetchTitleById() (+13 more)

### Community 45 - "catalogRepo.ts"
Cohesion: 0.23
Nodes (19): attachAbortSignal(), CatalogPageQueryParams, CatalogPageResult, CatalogTitleRow, createAbortError(), emptyCatalogSummary(), fetchCatalogPage(), fetchCatalogSummary() (+11 more)

### Community 46 - "catalog.ts"
Cohesion: 0.13
Nodes (16): EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES, KIND_ICONS, MEDIA_KINDS, MIN_DRAW_VOTE_COUNT, VALID_KIND_FILTERS (+8 more)

### Community 47 - "catalogSearch.ts"
Cohesion: 0.24
Nodes (15): getTitleServices(), buildTitleSearchIndex(), computeNameMatchScore(), EMPTY_WORD_SET, filterAndRankTitlesBySearch(), getSearchRelevanceScore(), getSearchRelevanceScoreForPreparedQuery(), getTitleSearchIndex() (+7 more)

### Community 48 - "Subscription"
Cohesion: 0.22
Nodes (14): matchesReminder(), PendingReminder, PlannedReminder, planRenewalReminders(), reconcileRenewalReminders(), ReconciliationInput, ReminderScheduler, RENEWAL_REMINDER_PREFIX (+6 more)

### Community 49 - "mappers.ts"
Cohesion: 0.17
Nodes (14): TMDB_ARTWORK, TmdbArtwork, queryClient, extractBrCertification(), formatEpisodesCount(), formatSeasonsCount(), isAnimeMedia(), isAnimeTvDetails() (+6 more)

### Community 50 - "@tanstack/react-query"
Cohesion: 0.22
Nodes (12): readWebOnlineStatus(), useNetworkStatus(), expo-network@~57.0.3, @tanstack/react-query@^5.108.2, expo-network, @tanstack/react-query, AppStateLike, NativeNetworkModule (+4 more)

### Community 51 - "client.ts"
Cohesion: 0.23
Nodes (11): Prioridade alta, getSupabaseAccessToken(), getSupabaseAnonKey(), getSupabaseUrl(), request(), sleepWithSignal(), CatalogBackendNotConfiguredError, CatalogRequestError (+3 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.13
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 53 - "recoveryService.ts"
Cohesion: 0.24
Nodes (13): completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError(), invalidatePasswordRecovery(), listeners, observeRecoveryPrincipal(), PrepareRecoveryResult (+5 more)

### Community 54 - "auth.ts"
Cohesion: 0.15
Nodes (12): AuthSession, AuthStatus, AuthUser, isValidAuthUser(), LoginCredentials, MAX_EMAIL_LENGTH, MAX_NEW_PASSWORD_BYTES, MAX_PASSWORD_LENGTH (+4 more)

### Community 55 - "HomeWelcomeTourOverlay.tsx"
Cohesion: 0.27
Nodes (10): useCenterEntranceStyle(), ConfettiParticle(), ConfettiSpec, createStyles(), GoldConfettiBurst(), createStyles(), HomeWelcomeTourOverlay(), HomeWelcomeTourOverlayProps (+2 more)

### Community 56 - "DrawRoulettePhase.tsx"
Cohesion: 0.29
Nodes (10): getArtworkUri(), TitleArtworkProps, buildReelItems(), createStyles(), DrawRoulettePhase(), DrawRoulettePhaseProps, ReelPosterItem, ReelPosterItemProps (+2 more)

### Community 57 - "subscriptionForm.ts"
Cohesion: 0.27
Nodes (10): ALLOWED_PROVIDER_NAMES, buildValidatedSubscription(), BuildValidatedSubscriptionInput, BuildValidatedSubscriptionResult, generateSubscriptionId(), MAX_SUBSCRIPTION_PRICE, parseMonthlyPriceInput(), RENEWAL_ALERT_DAY_OPTIONS (+2 more)

### Community 58 - "ModalPortal.tsx"
Cohesion: 0.22
Nodes (9): FocusTarget, getTabStops(), ModalFocusRef, ModalPortalHost(), ModalPortalProps, PortalActions, PortalActionsContext, PortalEntry (+1 more)

### Community 59 - "sheetDragGesture.ts"
Cohesion: 0.27
Nodes (8): baseInput, resolveSheetPanActivation(), resolveSheetPanEndAction(), SHEET_DRAG_ACTIVATION_PX, SheetPanActivationDecision, SheetPanActivationInput, SheetPanEndAction, SheetPanEndInput

### Community 60 - "loadCatalogPayload"
Cohesion: 0.33
Nodes (9): isL2CircuitOpen(), loadCatalogPayload(), logQuotaExceeded(), readFromL2(), readPositiveIntEnv(), runInBackground(), setInL1(), tripL2CircuitBreaker() (+1 more)

### Community 61 - "tmdb.test.mts"
Cohesion: 0.25
Nodes (4): ProxyCall, root, signTestJwt(), toBase64Url()

### Community 62 - "subscription.ts"
Cohesion: 0.32
Nodes (6): PROVIDER_DEEP_LINKS, SUBSCRIPTION_PROVIDERS, ProviderDeepLinkConfig, SUBSCRIPTION_PROVIDER_NAMES, SubscriptionProvider, SubscriptionProviderName

### Community 63 - "verifySessionJwt"
Cohesion: 0.33
Nodes (7): decodeJwtPayload(), extractBearerToken(), getParamRules(), hasValidClaims(), isJsonObject(), parseParams(), verifySessionJwt()

### Community 64 - "progressIndexStore.test.mts"
Cohesion: 0.29
Nodes (3): IndexedStorageAdapter, root, SeriesProgressMap

### Community 66 - "syncCatalog.test.mts"
Cohesion: 0.33
Nodes (4): RpcCall, rpcCalls, UpdateCall, updateCalls

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

### Community 68 - "themeContrast.test.mts"
Cohesion: 0.83
Nodes (3): contrastRatio(), relativeLuminance(), srgbChannelToLinear()

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 498 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `react-native` to `TitleDetailCard.tsx`, `useAuth`, `profileRepo.ts`, `useThemedStyles`, `dependencies`, `useMyList.ts`, `app/_layout.tsx`, `subscriptions.tsx`, `react-native`, `useTitleDetailsController.ts`, `DrawFiltersPhase.tsx`, `package.json`, `authService.ts`, `ThemeContext.tsx`, `secureStore.ts`, `react`, `AuthContext.tsx`, `WatchedTitleCard.tsx`, `useExploreCatalog.ts`, `renewalReminders.ts`, `useHomeWelcomeTour.ts`, `@tanstack/react-query`, `recoveryService.ts`, `HomeWelcomeTourOverlay.tsx`, `DrawRoulettePhase.tsx`, `ModalPortal.tsx`, `subscription.ts`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `TitleDetailCard.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10188261351052048 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `TitleDetailCard.tsx`, `useAuth`, `profileRepo.ts`, `useThemedStyles`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `useRouletteFlow.ts`, `useSeriesProgress.ts`, `subscriptions.tsx`, `titleRating.ts`, `react-native`, `useTitleDetailsController.ts`, `react-native`, `DrawFiltersPhase.tsx`, `useCatalog.ts`, `package.json`, `ThemeContext.tsx`, `AuthContext.tsx`, `WatchedTitleCard.tsx`, `useExploreCatalog.ts`, `renewalReminders.ts`, `useHomeWelcomeTour.ts`, `catalog.ts`, `@tanstack/react-query`, `passwordRecovery.test.mts`, `HomeWelcomeTourOverlay.tsx`, `DrawRoulettePhase.tsx`, `ModalPortal.tsx`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Should `useAuth` be split into smaller, more focused modules?**
  _Cohesion score 0.11755102040816326 - nodes in this community are weakly interconnected._
- **Why does `MediaTitle` connect `fetch-tmdb-artwork.mts` to `TitleDetailCard.tsx`, `useThemedStyles`, `useDrawHistory.ts`, `useMyList.ts`, `useRouletteFlow.ts`, `useSeriesProgress.ts`, `tmdb/index.ts`, `react-native`, `useTitleDetailsController.ts`, `Prioridade média`, `useCatalog.ts`, `details.ts`, `WatchedTitleCard.tsx`, `ref_node_assert`, `useExploreCatalog.ts`, `catalogRepo.ts`, `catalog.ts`, `catalogSearch.ts`, `mappers.ts`, `DrawRoulettePhase.tsx`, `tmdb.test.mts`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Should `profileRepo.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05352968676951847 - nodes in this community are weakly interconnected._