# Graph Report - NextWatch  (2026-12-09)

## Corpus Check
- 333 files · ~192,170 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .ttf 6, .example 1, (none) 1)

## Summary
- 2107 nodes · 7416 edges · 88 communities (75 shown, 13 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 171 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `070b3ead`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ThemeContext.tsx
- useAuth
- avatarValidation.ts
- TitleCardRatings.tsx
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- ModalPortal.tsx
- useDrawHistory.test.mts
- tmdb/index.ts
- progress/useSeriesProgress.ts
- useTheme
- titleRating.ts
- DrawRoulettePhase.tsx
- NextWatch
- (tabs)/index.tsx
- secureStore.ts
- offlineStore.ts
- sheetDragGesture.ts
- Prioridade média
- react
- media.ts
- authService.ts
- useNetworkStatus.ts
- RenewalRemindersContext.tsx
- catalogRepo.ts
- edit-profile.tsx
- signupOnboarding.ts
- scripts
- tsconfig.json
- metro.config.js
- RenewalRemindersModule.kt
- sync-catalog/index.ts
- (tabs)/_layout.tsx
- useTitleDetailsController.test.mts
- WatchedTitleCard.tsx
- ref_node_assert
- streamingLinks.ts
- renewalReminders.ts
- react-native
- cache.ts
- useExploreCatalog.ts
- catalog.ts
- subscription.ts
- supabase.ts
- quota.ts
- useProfile.ts
- params.ts
- passwordRecovery.test.mts
- sessionLifecycle.ts
- media.ts
- useRouletteFlow.test.mts
- avatarStorageService.ts
- progressIndexStore.test.mts
- AppText.tsx
- subscriptionForm.ts
- titleLookup.ts
- sync-streaming-plans/index.ts
- package.json
- TrailerEmbed.tsx
- seasonsWindow.test.mts
- watchedProgress.ts
- utils/contentRating.ts
- android
- drawHistoryRepo.test.mts
- overrides
- tmdb.test.mts
- recoveryService.ts
- expo-font
- usePasswordRecovery.ts
- expo-image-manipulator
- @react-native-community/datetimepicker
- @supabase/supabase-js
- expo-build-properties@~57.0.24
- fetch-tmdb-artwork.mts
- brandWordmark.test.mts
- dropdownPlacement.ts
- expo-constants@~57.0.25
- expo-crypto
- expo-secure-store

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 133 edges
2. `useTheme()` - 129 edges
3. `AppText()` - 126 edges
4. `react-native` - 105 edges
5. `react` - 98 edges
6. `Theme` - 68 edges
7. `useAuth()` - 63 edges
8. `MediaTitle` - 56 edges
9. `@expo/vector-icons` - 42 edges
10. `react-native-reanimated` - 42 edges

## Surprising Connections (you probably didn't know these)
- `Catálogo e Busca` --references--> `searchCatalogTitles()`  [INFERRED]
  README.md → services/tmdb/search.ts
- `Rotas & Telas (`app/`)` --references--> `RecoveryLinkGuard()`  [INFERRED]
  AGENTS.md → app/_layout.tsx
- `3. Invariantes Críticas de Negócio (Regras de Ouro)` --references--> `OperationSequencer`  [INFERRED]
  AGENTS.md → utils/offlineStoreCore.ts
- `Encerramento das migrações legadas` --references--> `useReconcileLegacyRouletteWatched()`  [INFERRED]
  docs/LEGACY_DEPRECATION.md → hooks/progress/useLegacyRouletteReconcile.ts
- `Encerramento das migrações legadas` --references--> `clearLegacyStorage()`  [INFERRED]
  docs/LEGACY_DEPRECATION.md → services/secureStore.ts

## Import Cycles
- None detected.

## Communities (88 total, 13 thin omitted)

### Community 0 - "ThemeContext.tsx"
Cohesion: 0.19
Nodes (13): darkTheme, lightTheme, parseHexRgb(), sharedMetrics, darkColors, lightColors, ResolvedThemeMode, ThemeColors (+5 more)

### Community 1 - "useAuth"
Cohesion: 0.11
Nodes (51): createStyles(), LoginScreen(), createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), AvatarChoice, createStyles() (+43 more)

### Community 2 - "avatarValidation.ts"
Cohesion: 0.10
Nodes (33): PhotoLibraryPermissionResult, pickAvatarAssetFromLibrary(), PickAvatarAssetResult, requestPhotoLibraryPermission(), AllowedAvatarExtension, AllowedAvatarMimeType, AVATAR_HEADER_PEEK_BYTES, decodeBase64PrefixToBytes() (+25 more)

### Community 3 - "TitleCardRatings.tsx"
Cohesion: 0.12
Nodes (35): AnimatedStarButton(), AnimatedStarButtonProps, createStyles(), PersonalRatingModal(), PersonalRatingModalProps, createStyles(), RatingInfoSheet(), RatingInfoSheetProps (+27 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (33): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+25 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.12
Nodes (32): useStreamingPlans(), EMPTY_SUBSCRIPTIONS, prepareSubscriptionChange(), SubscriptionChange, SubscriptionData, useSubscriptions(), createVersionedStorage(), DbJoinedPlan (+24 more)

### Community 6 - "dependencies"
Cohesion: 0.08
Nodes (25): dependencies, expo-blur@~57.0.3, expo-image@~57.0.5, expo-image-picker@~57.0.22, expo-linear-gradient@~57.0.2, expo-linking@~57.0.14, expo-router@~57.0.32, expo-splash-screen@~57.0.12 (+17 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.12
Nodes (35): sanitizeHexColor(), actionSequencer, applyPendingActionsOverlay(), deriveClientEventIdFromKey(), drawHistoryPendingActionsStore, drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY (+27 more)

### Community 8 - "package.json"
Cohesion: 0.13
Nodes (15): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, jsdom@^29.1.1, @types/react@~19.2.4 (+7 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.21
Nodes (14): corsHeaders, isJsonObject(), jsonResponse(), readJsonBody(), decodeJwtPayload(), extractBearerToken(), hasValidClaims(), verifySessionJwt() (+6 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.16
Nodes (18): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+10 more)

### Community 11 - "ModalPortal.tsx"
Cohesion: 0.22
Nodes (10): FocusTarget, getTabStops(), ModalFocusRef, ModalPortalHost(), ModalPortalProps, ModalPortalProvider(), PortalActions, PortalActionsContext (+2 more)

### Community 12 - "useDrawHistory.test.mts"
Cohesion: 0.07
Nodes (29): storage, act(), hookHarness(), memoryStorage(), registerHookMocks(), root, waitFor(), mediaFixture() (+21 more)

### Community 13 - "tmdb/index.ts"
Cohesion: 0.08
Nodes (47): getSupabaseAccessToken(), getSupabaseAnonKey(), getSupabaseUrl(), buildStaticFallbackCatalog(), fetchAllCatalogForProviders(), CatalogRequestOptions, getDevCatalogMetrics(), recordCatalogFetchStart() (+39 more)

### Community 14 - "progress/useSeriesProgress.ts"
Cohesion: 0.12
Nodes (37): BASE_STORAGE_KEY, EMPTY_MAP, PENDING_SYNC_PREFIX, progressIndexStore, seriesProgressStorage, EMPTY_IDS, enqueueLegacyReconcileTask(), legacyReconciledCache (+29 more)

### Community 15 - "useTheme"
Cohesion: 0.09
Nodes (41): BookmarkIcon(), BookmarkIconProps, styles, CollapsibleSection(), ConfettiParticle(), ConfettiSpec, createStyles(), GoldConfettiBurst() (+33 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.09
Nodes (33): usePersonalRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummaries(), useTitleRatingSummary(), getPersonalRatingCacheVersion(), getPersonalRatingStorageKey(), pendingWrites, personalRatingStorage (+25 more)

### Community 17 - "DrawRoulettePhase.tsx"
Cohesion: 0.12
Nodes (28): getArtworkUri(), TitleArtwork, TitleArtworkProps, buildReelItems(), createStyles(), DrawRoulettePhase(), DrawRoulettePhaseProps, ReelPosterItem (+20 more)

### Community 18 - "NextWatch"
Cohesion: 0.10
Nodes (20): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil, Build Android (EAS), Catálogo e Busca, Configuração e Instalação (+12 more)

### Community 19 - "(tabs)/index.tsx"
Cohesion: 0.11
Nodes (32): createStyles(), HomeScreen(), createStyles(), FilterCountBadge(), FilterCountBadgeProps, createStyles(), NextWatchLogo(), NextWatchLogoProps (+24 more)

### Community 20 - "secureStore.ts"
Cohesion: 0.22
Nodes (14): clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), SecureStore, Slot, SupabaseSecureStorage, CHUNK_MAX_BYTES (+6 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.05
Nodes (67): 1. Visão Geral & Stack, 2. Mapa Real do Código (Baseado no Grafo AST), 4. Fluxo de Verificação Estática & Testes, 5. Validação Dinâmica no Waydroid (Condicional), AGENTS.md — NextWatch, Controladores & Hooks de Domínio (`hooks/`), Passo 1: Checagem de disponibilidade, Passo 2: Ferramentas de Inspeção e Teste E2E (Somente quando ativo) (+59 more)

### Community 22 - "sheetDragGesture.ts"
Cohesion: 0.25
Nodes (9): useModalSheetGesture(), baseInput, resolveSheetPanActivation(), resolveSheetPanEndAction(), SHEET_DRAG_ACTIVATION_PX, SheetPanActivationDecision, SheetPanActivationInput, SheetPanEndAction (+1 more)

### Community 23 - "Prioridade média"
Cohesion: 0.13
Nodes (25): DbMyListRow, fetchMyList(), fetchMyListPage(), DbSeriesProgressRow, EMPTY_MAP, fetchAllWatchedProgress(), fetchAllWatchedProgressIds(), fetchWatchedProgressIdsPage() (+17 more)

### Community 24 - "react"
Cohesion: 0.07
Nodes (63): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), EMPTY_SAVED_TITLES (+55 more)

### Community 25 - "media.ts"
Cohesion: 0.11
Nodes (43): 3. Invariantes Críticas de Negócio (Regras de Ouro), OnboardingLayout(), getAllGenres(), getDrawGenres(), useAuth(), EMPTY_STRINGS, EMPTY_TITLES, CatalogStatus (+35 more)

### Community 26 - "authService.ts"
Cohesion: 0.09
Nodes (46): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), authAttemptTimestamps, AuthChangeEvent (+38 more)

### Community 27 - "useNetworkStatus.ts"
Cohesion: 0.31
Nodes (8): readWebOnlineStatus(), useNetworkStatus(), AppStateLike, NativeNetworkModule, NativeNetworkSubscription, NetworkStateLike, resolveNetworkOnlineStatus(), subscribeNativeConnectivity()

### Community 28 - "RenewalRemindersContext.tsx"
Cohesion: 0.13
Nodes (24): initialStatus, NativeRenewalRemindersProvider(), RemindersContext, RemindersContextValue, ReminderStatus, StartupNotificationPermissionOnly(), RENEWAL_REMINDER_PREFIX, clearForeignReminders() (+16 more)

### Community 29 - "catalogRepo.ts"
Cohesion: 0.23
Nodes (21): attachAbortSignal(), CatalogPageQueryParams, CatalogSummary, CatalogTitleRow, createAbortError(), emptyCatalogSummary(), fetchCatalogPage(), fetchCatalogSummary() (+13 more)

### Community 30 - "edit-profile.tsx"
Cohesion: 0.12
Nodes (27): createStyles(), EditProfileForm(), EditProfileScreen(), computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps, styles, createStyles() (+19 more)

### Community 31 - "signupOnboarding.ts"
Cohesion: 0.29
Nodes (12): @react-native-async-storage/async-storage, clearPendingOnboardingUserId(), PENDING_ONBOARDING_STORAGE_KEY, readPendingOnboardingUserId(), writePendingOnboardingUserId(), initializeUserProfile(), prepareSignupOnboarding(), restoreSignupOnboarding() (+4 more)

### Community 32 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, android, artwork, ios, lint, prepare:recovery-site, start, start:tunnel (+2 more)

### Community 33 - "tsconfig.json"
Cohesion: 0.20
Nodes (9): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, noEmit, paths, strict, exclude, extends (+1 more)

### Community 34 - "metro.config.js"
Cohesion: 0.17
Nodes (7): config, { getDefaultConfig }, expo@~57.0.33, { withAppBuildGradle }, { AndroidConfig, withAndroidStyles }, { withEntitlementsPlist }, expo

### Community 35 - "RenewalRemindersModule.kt"
Cohesion: 0.11
Nodes (4): rearmRenewalAlarms(), RenewalClockReceiver, RenewalDateTrigger, RenewalRemindersModule

### Community 36 - "sync-catalog/index.ts"
Cohesion: 0.10
Nodes (20): CANONICAL_PROVIDERS, getBrazilianContentRating(), TmdbRatingsResponse, constantTimeEqual(), resolveSecretKey(), authorizeRequest(), CatalogBatchRow, DateRange (+12 more)

### Community 37 - "(tabs)/_layout.tsx"
Cohesion: 0.16
Nodes (12): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), NextWatchWordmarkProps, WORDMARK_ASPECT_RATIO, TAB_BAR_GAP (+4 more)

### Community 38 - "useTitleDetailsController.test.mts"
Cohesion: 0.12
Nodes (17): catalogHooks, details, detailsCalls, detailsGate, episodes, episodesCalls, episodesGate, openedServices (+9 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.19
Nodes (14): root, DrawHistoryEntry, VALID_ACTIONS, MediaKind, areDrawHistoryCardPropsEqual(), areDrawHistoryEntriesEqual(), areMediaTitleCardFieldsEqual(), areMediaTitleCardPropsEqual() (+6 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.08
Nodes (18): formatWatchFooterLabel(), isStreamingSectionVisible(), SERVICE_PREPOSITIONS, modules, root, session, root, root (+10 more)

### Community 41 - "streamingLinks.ts"
Cohesion: 0.08
Nodes (47): AFFILIATE_REDIRECT_HOSTS, AniListResponse, applyHomepageFallback(), CacheEntry, DETAIL_PATH_PATTERNS, ExtractedOffers, extractOffersFromNode(), fetchStreamingLinksMap() (+39 more)

### Community 42 - "renewalReminders.ts"
Cohesion: 0.16
Nodes (23): matchesReminder(), mergeAndPruneDeliveredReminderIds(), PendingReminder, PlannedReminder, planRenewalReminders(), reconcileRenewalReminders(), ReconciliationInput, ReminderScheduler (+15 more)

### Community 43 - "react-native"
Cohesion: 0.06
Nodes (60): BottomFadeScrim(), CollapsibleSectionProps, styles, createStyles(), FilterChip(), FilterChipProps, FloatingDropdownProps, ModalPortal() (+52 more)

### Community 44 - "cache.ts"
Cohesion: 0.26
Nodes (14): buildCanonicalCacheKey(), getCatalogPayload(), getFromL1(), inFlightRequests, isL2CircuitOpen(), l1Cache, L1CacheEntry, loadCatalogPayload() (+6 more)

### Community 45 - "useExploreCatalog.ts"
Cohesion: 0.20
Nodes (12): getTitleAverageRating(), ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter, SortOption, CatalogPageResult, comparePopularityTieBreakers(), compareTitleAndId() (+4 more)

### Community 46 - "catalog.ts"
Cohesion: 0.09
Nodes (41): EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES, KIND_ICONS, MEDIA_KINDS, MIN_DRAW_RATING, MIN_DRAW_VOTE_COUNT (+33 more)

### Community 47 - "subscription.ts"
Cohesion: 0.23
Nodes (10): FALLBACK_STREAMING_PLANS, PROVIDER_DEEP_LINKS, plansStorage, fetchStreamingPlans(), isStreamingPlan(), mapRowToStreamingPlan(), ProviderDeepLinkConfig, StreamingPlan (+2 more)

### Community 48 - "supabase.ts"
Cohesion: 0.20
Nodes (11): Encerramento das migrações legadas, deleteLegacyAuthTokens(), getSupabaseClient(), legacyOperation, migrateLegacySession(), migrateLegacySupabaseSession(), purgeLegacyAuthTokens(), resolvedUrl (+3 more)

### Community 49 - "quota.ts"
Cohesion: 0.33
Nodes (9): readPositiveIntEnv(), checkIngressQuota(), consumeLocalQuota(), consumeSharedQuota(), consumeUpstreamQuota(), LocalQuotaEntry, localRateLimits, logQuotaExceeded() (+1 more)

### Community 50 - "useProfile.ts"
Cohesion: 0.13
Nodes (28): isAvatarPresetId(), isAvatarType(), PrepareAvatarUploadResult, SelectedAvatarAsset, useProfile(), UserProfile, ValidatedProfileMutation, validateProfilePayload() (+20 more)

### Community 51 - "params.ts"
Cohesion: 0.22
Nodes (9): ALLOWED_APPEND_TOKENS, ALLOWED_ENDPOINT_REGEX, DETAIL_PARAMS, DISCOVER_PARAMS, getParamRules(), LANGUAGE_PARAMS, PAGE_PARAMS, parseParams() (+1 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.12
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 53 - "sessionLifecycle.ts"
Cohesion: 0.28
Nodes (8): registerSessionSignOutHandler(), registerSessionUserChangeHandler(), runHandlers(), runSessionSignOutHandlers(), runSessionUserChangeHandlers(), SessionHandler, signOutHandlers, userChangeHandlers

### Community 54 - "media.ts"
Cohesion: 0.20
Nodes (20): getTitleServices(), CATALOG, mergeTitleIntoCatalog(), searchCatalogTitles(), searchStaticCatalog(), normalizeSearchText(), buildTitleSearchIndex(), computeNameMatchScore() (+12 more)

### Community 55 - "useRouletteFlow.test.mts"
Cohesion: 0.11
Nodes (17): catalog, DrawRequest, DrawResult, marked, movie, otherGenre, progressTitleIds, recorded (+9 more)

### Community 56 - "avatarStorageService.ts"
Cohesion: 0.17
Nodes (23): AVATAR_SIGNED_URL_REFRESH_BUFFER_MS, AVATAR_SIGNED_URL_TTL_SECONDS, AVATARS_BUCKET, createSignedAvatarUrl(), invalidateFailedAvatarUrl(), invalidateSignedAvatarUrl(), lastImageErrorRefresh, pendingSignedAvatarUrlRequests (+15 more)

### Community 57 - "progressIndexStore.test.mts"
Cohesion: 0.20
Nodes (5): IndexedStorageAdapter, root, SeriesProgressMap, FALLBACK_ICON_GLYPHS, getFallbackIconGlyph()

### Community 58 - "AppText.tsx"
Cohesion: 0.12
Nodes (28): createStyles(), TitleDetailsScreen(), AppTextProps, createStyles(), textStyle, BottomFadeScrimProps, createStyles(), ExpandableBody() (+20 more)

### Community 59 - "subscriptionForm.ts"
Cohesion: 0.19
Nodes (14): StreamingPlanBillingCycle, SUBSCRIPTION_PROVIDER_NAMES, SubscriptionPriceMode, ALLOWED_PROVIDER_NAMES, buildValidatedSubscription(), BuildValidatedSubscriptionInput, BuildValidatedSubscriptionResult, generateSubscriptionId() (+6 more)

### Community 60 - "titleLookup.ts"
Cohesion: 0.14
Nodes (46): TMDB_ARTWORK, TmdbArtwork, getSessionQueryCacheVersion(), queryClient, createAbortError(), hasCatalogBackend(), isAbortError(), raceWithAbort() (+38 more)

### Community 61 - "sync-streaming-plans/index.ts"
Cohesion: 0.15
Nodes (17): authorizeRequest(), constantTimeEqual(), ExistingPlanRow, fetchExternalFeedByProvider(), isJsonObject(), LIVE_SOURCES, parseAppleTvHtml(), parseBrlPrice() (+9 more)

### Community 62 - "package.json"
Cohesion: 0.11
Nodes (18): allowScripts, unrs-resolver@1.12.2, expo-haptics@~57.0.3, expo-network@~57.0.3, expo-notifications@~57.0.26, expo-status-bar@~57.0.1, react-dom@19.2.3, react-native-web@~0.21.0 (+10 more)

### Community 63 - "TrailerEmbed.tsx"
Cohesion: 0.14
Nodes (16): ErrorBoundaryProps, ErrorBoundaryState, styles, TrailerEmbed(), TrailerEmbedProps, IFRAME_STYLE, TrailerEmbed(), WebViewErrorBoundary (+8 more)

### Community 64 - "seasonsWindow.test.mts"
Cohesion: 0.29
Nodes (4): SEASONS_COLLAPSE_THRESHOLD, SEASONS_INITIAL_VISIBLE_COUNT, SeasonWindowItem, SelectVisibleSeasonsOptions

### Community 65 - "watchedProgress.ts"
Cohesion: 0.22
Nodes (17): isSerialTitle(), applyTitleWatchedState(), buildWatchedTitleIdsOrdered(), computeMyListsCounts(), countWatchedSeriesEpisodes(), hasEntries(), hasWatchedAnyPart(), isMovieCompleted() (+9 more)

### Community 66 - "utils/contentRating.ts"
Cohesion: 0.19
Nodes (20): BirthDatePicker(), buildPickerBounds(), clampIsoDate(), clampLocalDate(), createStyles(), BirthDatePickerHandle, BirthDatePickerProps, BirthDatePicker() (+12 more)

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

### Community 69 - "overrides"
Cohesion: 0.40
Nodes (5): minimatch, uuid, overrides, @expo/fingerprint, @expo/ngrok

### Community 70 - "tmdb.test.mts"
Cohesion: 0.25
Nodes (4): ProxyCall, root, signTestJwt(), toBase64Url()

### Community 72 - "recoveryService.ts"
Cohesion: 0.22
Nodes (14): completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError(), invalidatePasswordRecovery(), listeners, observeRecoveryPrincipal(), PrepareRecoveryResult (+6 more)

### Community 74 - "usePasswordRecovery.ts"
Cohesion: 0.12
Nodes (29): APP_FONTS, RecoveryLinkGuard(), RootLayout(), RootLayoutShell(), styles, unstable_settings, FONT_NAMES, RenewalRemindersProvider() (+21 more)

### Community 80 - "fetch-tmdb-artwork.mts"
Cohesion: 0.24
Nodes (10): artwork, doubts, findBest(), isBearer, KEY, Match, normalize(), score() (+2 more)

### Community 81 - "brandWordmark.test.mts"
Cohesion: 0.11
Nodes (6): output, wellKnown, decodeRgbaPng(), paethPredictor(), PNG_SIGNATURE, FONT_FILES

### Community 82 - "dropdownPlacement.ts"
Cohesion: 0.33
Nodes (5): computeDropdownPlacement(), DropdownAnchorRect, DropdownPlacementInput, DropdownPlacementResult, DropdownVerticalPlacement

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 658 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `react-native` to `ThemeContext.tsx`, `useAuth`, `avatarValidation.ts`, `TitleCardRatings.tsx`, `dependencies`, `useMyList.ts`, `ModalPortal.tsx`, `useTheme`, `DrawRoulettePhase.tsx`, `(tabs)/index.tsx`, `secureStore.ts`, `react`, `media.ts`, `authService.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `edit-profile.tsx`, `(tabs)/_layout.tsx`, `streamingLinks.ts`, `useExploreCatalog.ts`, `subscription.ts`, `supabase.ts`, `AppText.tsx`, `titleLookup.ts`, `package.json`, `TrailerEmbed.tsx`, `utils/contentRating.ts`, `recoveryService.ts`, `usePasswordRecovery.ts`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useAuth` be split into smaller, more focused modules?**
  _Cohesion score 0.1110576923076923 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `ThemeContext.tsx`, `useAuth`, `TitleCardRatings.tsx`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `ModalPortal.tsx`, `useDrawHistory.test.mts`, `progress/useSeriesProgress.ts`, `useTheme`, `titleRating.ts`, `DrawRoulettePhase.tsx`, `(tabs)/index.tsx`, `media.ts`, `authService.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `edit-profile.tsx`, `(tabs)/_layout.tsx`, `useTitleDetailsController.test.mts`, `react-native`, `useExploreCatalog.ts`, `catalog.ts`, `subscription.ts`, `useProfile.ts`, `passwordRecovery.test.mts`, `AppText.tsx`, `package.json`, `TrailerEmbed.tsx`, `utils/contentRating.ts`, `usePasswordRecovery.ts`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Should `avatarValidation.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10303030303030303 - nodes in this community are weakly interconnected._
- **Why does `MediaTitle` connect `media.ts` to `TitleCardRatings.tsx`, `useDrawHistory.ts`, `useMyList.ts`, `useDrawHistory.test.mts`, `tmdb/index.ts`, `useTheme`, `DrawRoulettePhase.tsx`, `(tabs)/index.tsx`, `Prioridade média`, `react`, `catalogRepo.ts`, `useTitleDetailsController.test.mts`, `WatchedTitleCard.tsx`, `react-native`, `useExploreCatalog.ts`, `catalog.ts`, `media.ts`, `useRouletteFlow.test.mts`, `AppText.tsx`, `titleLookup.ts`, `watchedProgress.ts`, `tmdb.test.mts`, `fetch-tmdb-artwork.mts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `TitleCardRatings.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.12403100775193798 - nodes in this community are weakly interconnected._