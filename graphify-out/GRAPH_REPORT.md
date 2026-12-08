# Graph Report - NextWatch  (2026-12-08)

## Corpus Check
- 313 files · ~178,366 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .ttf 6, .example 1, (none) 1)

## Summary
- 2006 nodes · 7067 edges · 84 communities (80 shown, 4 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 164 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0c3697c3`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- useThemedStyles
- useAuth
- avatarValidation.ts
- Theme
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- app/_layout.tsx
- useMyList.test.mts
- tmdb/index.ts
- progress/useSeriesProgress.ts
- useTheme
- titleRating.ts
- DrawRoulettePhase.tsx
- NextWatch
- useTitleDetailsController.ts
- createProgressIndexStore
- offlineStore.ts
- sheetDragGesture.ts
- Prioridade média
- (tabs)/index.tsx
- media.ts
- authService.ts
- useNetworkStatus.ts
- RenewalRemindersContext.tsx
- secureStore.ts
- react
- signupOnboarding.ts
- scripts
- tsconfig.json
- metro.config.js
- RenewalRemindersModule.kt
- sync-catalog/index.ts
- supabase.ts
- useTitleDetailsController.test.mts
- WatchedTitleCard.tsx
- ref_node_assert
- streamingLinks.ts
- renewalReminders.ts
- react-native
- cache.ts
- catalogRepo.ts
- catalog.ts
- subscription.ts
- AGENTS.md — NextWatch
- quota.ts
- useProfile.ts
- params.ts
- passwordRecovery.test.mts
- AuthContext.tsx
- search.ts
- useRouletteFlow.test.mts
- avatarStorageService.ts
- useAuth
- (tabs)/_layout.tsx
- subscriptionForm.ts
- titleLookup.ts
- sync-streaming-plans/index.ts
- package.json
- ModalPortal.tsx
- avatarPickerService.ts
- isValidEmail
- utils/contentRating.ts
- android
- avatarSignedUrlCache.ts
- overrides
- tmdb.test.mts
- recoveryService.ts
- progressIndexStore.test.mts
- usePasswordRecovery.ts
- Funcionalidades
- progressIndexStore.ts
- client.ts
- fetch-tmdb-artwork.mts
- brandWordmark.test.mts
- useDailyTitles.ts

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 127 edges
2. `useTheme()` - 127 edges
3. `AppText()` - 122 edges
4. `react-native` - 102 edges
5. `react` - 92 edges
6. `Theme` - 66 edges
7. `useAuth()` - 62 edges
8. `MediaTitle` - 55 edges
9. `AppIcon()` - 45 edges
10. `@expo/vector-icons` - 41 edges

## Surprising Connections (you probably didn't know these)
- `Serviços, Repositórios & Utilitários (`services/` & `utils/`)` --references--> `createOperationSequencer()`  [INFERRED]
  AGENTS.md → utils/offlineStoreCore.ts
- `Catálogo e Busca` --references--> `searchCatalogTitles()`  [INFERRED]
  README.md → services/tmdb/search.ts
- `Rotas & Telas (`app/`)` --references--> `RecoveryLinkGuard()`  [INFERRED]
  AGENTS.md → app/_layout.tsx
- `3. Invariantes Críticas de Negócio (Regras de Ouro)` --references--> `OperationSequencer`  [INFERRED]
  AGENTS.md → utils/offlineStoreCore.ts
- `Encerramento das migrações legadas` --references--> `useReconcileLegacyRouletteWatched()`  [INFERRED]
  docs/LEGACY_DEPRECATION.md → hooks/progress/useLegacyRouletteReconcile.ts

## Import Cycles
- None detected.

## Communities (84 total, 4 thin omitted)

### Community 0 - "useThemedStyles"
Cohesion: 0.06
Nodes (68): createStyles(), TitleDetailsScreen(), AppTextProps, createStyles(), textStyle, BackButton(), BackButtonProps, createStyles() (+60 more)

### Community 1 - "useAuth"
Cohesion: 0.12
Nodes (45): createStyles(), LoginScreen(), createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), EditProfileScreen(), createStyles() (+37 more)

### Community 2 - "avatarValidation.ts"
Cohesion: 0.14
Nodes (22): AllowedAvatarExtension, AllowedAvatarMimeType, AVATAR_HEADER_PEEK_BYTES, decodeBase64PrefixToBytes(), decodeBase64ToBytes(), detectAvatarImageFormat(), estimateBase64ByteLength(), extractAvatarImageDimensions() (+14 more)

### Community 3 - "Theme"
Cohesion: 0.09
Nodes (53): AppIcon(), AppIconProps, ensureMaterialFontLoaded(), fontListeners, FontLoadStatus, isMaterialFontReady(), MATERIAL_FONT_FAMILY, notifyFontListeners() (+45 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (33): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+25 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.15
Nodes (24): EMPTY_SUBSCRIPTIONS, prepareSubscriptionChange(), SubscriptionChange, SubscriptionData, useSubscriptions(), deleteSubscription(), fetchSubscriptions(), isSubscription() (+16 more)

### Community 6 - "dependencies"
Cohesion: 0.07
Nodes (30): dependencies, expo-blur@~57.0.3, expo-font@~57.0.4, expo-haptics@~57.0.3, expo-image@~57.0.5, expo-image-picker@~57.0.22, expo-linear-gradient@~57.0.2, expo-notifications@~57.0.26 (+22 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.11
Nodes (35): sanitizeHexColor(), VALID_MEDIA_KINDS, actionSequencer, applyPendingActionsOverlay(), deriveClientEventIdFromKey(), drawHistoryPendingActionsStore, drawHistoryPendingStore, drawHistoryStorage (+27 more)

### Community 8 - "package.json"
Cohesion: 0.13
Nodes (15): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, jsdom@^29.1.1, @types/react@~19.2.4 (+7 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.21
Nodes (14): corsHeaders, isJsonObject(), jsonResponse(), readJsonBody(), decodeJwtPayload(), extractBearerToken(), hasValidClaims(), verifySessionJwt() (+6 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.17
Nodes (16): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+8 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.15
Nodes (15): APP_FONTS, RootLayout(), RootLayoutShell(), styles, unstable_settings, FONT_NAMES, RenewalRemindersProvider(), normalizeColorScheme() (+7 more)

### Community 12 - "useMyList.test.mts"
Cohesion: 0.07
Nodes (29): storage, act(), hookHarness(), memoryStorage(), registerHookMocks(), root, waitFor(), mediaFixture() (+21 more)

### Community 13 - "tmdb/index.ts"
Cohesion: 0.07
Nodes (61): buildReelItems(), TMDB_ARTWORK, TmdbArtwork, buildStaticFallbackCatalog(), fetchAllCatalogForProviders(), getDevCatalogMetrics(), recordCatalogFetchStart(), MAX_PAGES_PER_ENDPOINT (+53 more)

### Community 14 - "progress/useSeriesProgress.ts"
Cohesion: 0.12
Nodes (37): BASE_STORAGE_KEY, EMPTY_MAP, PENDING_SYNC_PREFIX, progressIndexStore, seriesProgressStorage, EMPTY_IDS, enqueueLegacyReconcileTask(), legacyReconciledCache (+29 more)

### Community 15 - "useTheme"
Cohesion: 0.18
Nodes (20): BookmarkIcon(), BookmarkIconProps, styles, CollapsibleSection(), createStyles(), getServiceInitials(), ServiceLogo, ServiceLogoListProps (+12 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.11
Nodes (33): OnboardingLayout(), useAuth(), progressMutationScope(), usePersonalRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummaries(), useTitleRatingSummary(), getPersonalRatingCacheVersion() (+25 more)

### Community 17 - "DrawRoulettePhase.tsx"
Cohesion: 0.10
Nodes (26): NextWatchWordmarkProps, WORDMARK_ASPECT_RATIO, getArtworkUri(), TitleArtwork, TitleArtworkProps, createStyles(), DrawHistoryCard, DrawHistoryCardProps (+18 more)

### Community 18 - "NextWatch"
Cohesion: 0.15
Nodes (13): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Build Android (EAS), Configuração e Instalação, Estrutura do Projeto, NextWatch (+5 more)

### Community 19 - "useTitleDetailsController.ts"
Cohesion: 0.24
Nodes (15): applyTitleWatchedState(), buildWatchedTitleIdsOrdered(), computeMyListsCounts(), countWatchedSeriesEpisodes(), hasEntries(), hasWatchedAnyPart(), isMovieCompleted(), isSeriesCompleted() (+7 more)

### Community 20 - "createProgressIndexStore"
Cohesion: 0.35
Nodes (15): arraysEqual(), createProgressIndexStore(), bootstrapFromLegacyKeysUnsafe(), buildIndexKey(), buildProgressKey(), ensureIndexUnsafe(), hasPending(), readIndex() (+7 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.09
Nodes (37): asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), createVersionedStorage(), readStorageFlag(), Item, Op, createOperationSequencer() (+29 more)

### Community 22 - "sheetDragGesture.ts"
Cohesion: 0.14
Nodes (17): scrollWrapperStyles, SheetScrollContext, SheetScrollContextValue, ModalSheetGestureOptions, ModalShellVariant, useCenterEntranceStyle(), useModalSheetGesture(), react-native-gesture-handler@~2.32.0 (+9 more)

### Community 23 - "Prioridade média"
Cohesion: 0.13
Nodes (26): DbMyListRow, fetchMyList(), fetchMyListPage(), DbSeriesProgressRow, EMPTY_MAP, fetchAllWatchedProgress(), fetchAllWatchedProgressIds(), fetchWatchedProgressIdsPage() (+18 more)

### Community 24 - "(tabs)/index.tsx"
Cohesion: 0.09
Nodes (54): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), HomeScreen() (+46 more)

### Community 25 - "media.ts"
Cohesion: 0.14
Nodes (31): 3. Invariantes Críticas de Negócio (Regras de Ouro), CATALOG, EMPTY_STRINGS, EMPTY_TITLES, CatalogStatus, useCatalogSearch(), useTitleById(), useTitlesByIds() (+23 more)

### Community 26 - "authService.ts"
Cohesion: 0.10
Nodes (25): authAttemptTimestamps, AuthChangeEvent, clearAuthSession(), clearLocalAuthSessionOnly(), PRESERVED_STORAGE_KEYS, signOut(), trySdkSignOut(), confirmLocalSignOut() (+17 more)

### Community 27 - "useNetworkStatus.ts"
Cohesion: 0.31
Nodes (8): readWebOnlineStatus(), useNetworkStatus(), AppStateLike, NativeNetworkModule, NativeNetworkSubscription, NetworkStateLike, resolveNetworkOnlineStatus(), subscribeNativeConnectivity()

### Community 28 - "RenewalRemindersContext.tsx"
Cohesion: 0.19
Nodes (13): initialStatus, NativeRenewalRemindersProvider(), RemindersContext, RemindersContextValue, ReminderStatus, StartupNotificationPermissionOnly(), ensureRenewalChannel(), getRenewalPermission() (+5 more)

### Community 29 - "secureStore.ts"
Cohesion: 0.25
Nodes (12): clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), Slot, CHUNK_MAX_BYTES, itemChunkKey(), metaChunkKey() (+4 more)

### Community 30 - "react"
Cohesion: 0.16
Nodes (20): createStyles(), ProfileSnapshot, computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps, styles, createStyles(), HEADER_AVATAR_BORDER_WIDTH (+12 more)

### Community 31 - "signupOnboarding.ts"
Cohesion: 0.26
Nodes (13): @react-native-async-storage/async-storage, clearPendingOnboardingUserId(), PENDING_ONBOARDING_STORAGE_KEY, readPendingOnboardingUserId(), writePendingOnboardingUserId(), initializeUserProfile(), registerSessionSignOutHandler(), prepareSignupOnboarding() (+5 more)

### Community 32 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, android, artwork, ios, lint, prepare:recovery-site, start, start:tunnel (+2 more)

### Community 33 - "tsconfig.json"
Cohesion: 0.20
Nodes (9): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, noEmit, paths, strict, exclude, extends (+1 more)

### Community 34 - "metro.config.js"
Cohesion: 0.20
Nodes (6): config, { getDefaultConfig }, expo@~57.0.33, { withAppBuildGradle }, { withEntitlementsPlist }, expo

### Community 35 - "RenewalRemindersModule.kt"
Cohesion: 0.11
Nodes (4): rearmRenewalAlarms(), RenewalClockReceiver, RenewalDateTrigger, RenewalRemindersModule

### Community 36 - "sync-catalog/index.ts"
Cohesion: 0.10
Nodes (20): CANONICAL_PROVIDERS, getBrazilianContentRating(), TmdbRatingsResponse, constantTimeEqual(), resolveSecretKey(), authorizeRequest(), CatalogBatchRow, DateRange (+12 more)

### Community 37 - "supabase.ts"
Cohesion: 0.17
Nodes (13): Encerramento das migrações legadas, SecureStore, SupabaseSecureStorage, deleteLegacyAuthTokens(), getSupabaseClient(), legacyOperation, migrateLegacySession(), migrateLegacySupabaseSession() (+5 more)

### Community 38 - "useTitleDetailsController.test.mts"
Cohesion: 0.12
Nodes (17): catalogHooks, details, detailsCalls, detailsGate, episodes, episodesCalls, episodesGate, openedServices (+9 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.23
Nodes (12): root, DrawHistoryEntry, areDrawHistoryCardPropsEqual(), areDrawHistoryEntriesEqual(), areMediaTitleCardFieldsEqual(), areMediaTitleCardPropsEqual(), areRatingSummariesEqual(), areStringArraysEqual() (+4 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.10
Nodes (9): modules, root, session, root, root, RpcCall, rpcCalls, UpdateCall (+1 more)

### Community 41 - "streamingLinks.ts"
Cohesion: 0.08
Nodes (48): AFFILIATE_REDIRECT_HOSTS, AniListResponse, applyHomepageFallback(), CacheEntry, DETAIL_PATH_PATTERNS, ExtractedOffers, extractOffersFromNode(), fetchStreamingLinksMap() (+40 more)

### Community 42 - "renewalReminders.ts"
Cohesion: 0.15
Nodes (22): matchesReminder(), PendingReminder, PlannedReminder, planRenewalReminders(), reconcileRenewalReminders(), ReconciliationInput, ReminderScheduler, RENEWAL_REMINDER_PREFIX (+14 more)

### Community 43 - "react-native"
Cohesion: 0.09
Nodes (42): BottomFadeScrim(), createStyles(), FilterChip(), FilterChipProps, createStyles(), StreamingChip(), StreamingChipProps, createStyles() (+34 more)

### Community 44 - "cache.ts"
Cohesion: 0.26
Nodes (14): buildCanonicalCacheKey(), getCatalogPayload(), getFromL1(), inFlightRequests, isL2CircuitOpen(), l1Cache, L1CacheEntry, loadCatalogPayload() (+6 more)

### Community 45 - "catalogRepo.ts"
Cohesion: 0.20
Nodes (23): useSaveContentRating(), attachAbortSignal(), CatalogPageQueryParams, CatalogPageResult, CatalogSummary, CatalogTitleRow, createAbortError(), emptyCatalogSummary() (+15 more)

### Community 46 - "catalog.ts"
Cohesion: 0.07
Nodes (52): EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES, getAllGenres(), getConfirmedTitleServices(), getDrawGenres(), getKindIcon() (+44 more)

### Community 47 - "subscription.ts"
Cohesion: 0.14
Nodes (18): FALLBACK_STREAMING_PLANS, getDefaultPlanForProvider(), PROVIDER_DEEP_LINKS, SUBSCRIPTION_PROVIDERS, plansStorage, useStreamingPlans(), DbJoinedPlan, DbStreamingPlanRow (+10 more)

### Community 48 - "AGENTS.md — NextWatch"
Cohesion: 0.17
Nodes (11): 1. Visão Geral & Stack, 2. Mapa Real do Código (Baseado no Grafo AST), 4. Fluxo de Verificação Estática & Testes, 5. Validação Dinâmica no Waydroid (Condicional), AGENTS.md — NextWatch, Controladores & Hooks de Domínio (`hooks/`), Passo 1: Checagem de disponibilidade, Passo 2: Ferramentas de Inspeção e Teste E2E (Somente quando ativo) (+3 more)

### Community 49 - "quota.ts"
Cohesion: 0.33
Nodes (9): readPositiveIntEnv(), checkIngressQuota(), consumeLocalQuota(), consumeSharedQuota(), consumeUpstreamQuota(), LocalQuotaEntry, localRateLimits, logQuotaExceeded() (+1 more)

### Community 50 - "useProfile.ts"
Cohesion: 0.13
Nodes (30): AVATAR_PRESET_IDS, AVATAR_PRESETS, AvatarPresetOption, AvatarPresetSources, AvatarType, isAvatarPresetId(), isAvatarType(), PRESET_ID_SET (+22 more)

### Community 51 - "params.ts"
Cohesion: 0.22
Nodes (9): ALLOWED_APPEND_TOKENS, ALLOWED_ENDPOINT_REGEX, DETAIL_PARAMS, DISCOVER_PARAMS, getParamRules(), LANGUAGE_PARAMS, PAGE_PARAMS, parseParams() (+1 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.12
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 53 - "AuthContext.tsx"
Cohesion: 0.13
Nodes (21): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), onAuthStateChange(), refreshAuthSession() (+13 more)

### Community 54 - "search.ts"
Cohesion: 0.21
Nodes (16): getTitleServices(), normalizeSearchText(), buildTitleSearchIndex(), computeNameMatchScore(), EMPTY_WORD_SET, filterAndRankTitlesBySearch(), getSearchRelevanceScore(), getSearchRelevanceScoreForPreparedQuery() (+8 more)

### Community 55 - "useRouletteFlow.test.mts"
Cohesion: 0.11
Nodes (17): catalog, DrawRequest, DrawResult, marked, movie, otherGenre, progressTitleIds, recorded (+9 more)

### Community 56 - "avatarStorageService.ts"
Cohesion: 0.40
Nodes (13): invalidateSignedAvatarUrl(), AVATAR_UPLOAD_CACHE_CONTROL, deleteCustomAvatar(), enqueuePendingAvatarDeletion(), getPendingDeletesKey(), isStorageNotFoundError(), readPendingAvatarDeletions(), reconcilePendingAvatarDeletions() (+5 more)

### Community 57 - "useAuth"
Cohesion: 0.11
Nodes (20): ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter, SortOption, useExploreCatalog(), mockControl, MockQueryCall, root (+12 more)

### Community 58 - "(tabs)/_layout.tsx"
Cohesion: 0.29
Nodes (9): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), TAB_BAR_GAP, TAB_BAR_HEIGHT, TAB_BAR_ITEM_HEIGHT (+1 more)

### Community 59 - "subscriptionForm.ts"
Cohesion: 0.20
Nodes (13): SUBSCRIPTION_PROVIDER_NAMES, SubscriptionPriceMode, ALLOWED_PROVIDER_NAMES, buildValidatedSubscription(), BuildValidatedSubscriptionInput, BuildValidatedSubscriptionResult, generateSubscriptionId(), MAX_SUBSCRIPTION_PRICE (+5 more)

### Community 60 - "titleLookup.ts"
Cohesion: 0.27
Nodes (27): useTitleQuickDetails(), getSessionQueryCacheVersion(), queryClient, createAbortError(), hasCatalogBackend(), isAbortError(), raceWithAbort(), extractRegularTmdbSeasons() (+19 more)

### Community 61 - "sync-streaming-plans/index.ts"
Cohesion: 0.15
Nodes (17): authorizeRequest(), constantTimeEqual(), ExistingPlanRow, fetchExternalFeedByProvider(), isJsonObject(), LIVE_SOURCES, parseAppleTvHtml(), parseBrlPrice() (+9 more)

### Community 62 - "package.json"
Cohesion: 0.08
Nodes (24): allowScripts, unrs-resolver@1.12.2, expo-build-properties@~57.0.24, expo-constants@~57.0.25, expo-crypto@57.0.4, expo-image-manipulator@~57.0.22, expo-network@~57.0.3, expo-status-bar@~57.0.1 (+16 more)

### Community 63 - "ModalPortal.tsx"
Cohesion: 0.22
Nodes (10): FocusTarget, getTabStops(), ModalFocusRef, ModalPortalHost(), ModalPortalProps, ModalPortalProvider(), PortalActions, PortalActionsContext (+2 more)

### Community 64 - "avatarPickerService.ts"
Cohesion: 0.23
Nodes (12): SelectedAvatarAsset, PhotoLibraryPermissionResult, pickAvatarAssetFromLibrary(), PickAvatarAssetResult, requestPhotoLibraryPermission(), computeAvatarResizeTarget(), isAllowedAvatarMimeType(), MAX_AVATAR_DIMENSION (+4 more)

### Community 65 - "isValidEmail"
Cohesion: 0.36
Nodes (9): changeUserPassword(), checkAuthRateLimit(), formatSupabaseError(), loginWithCredentials(), registerAccount(), resendSignupConfirmation(), signInInternal(), isValidAuthUser() (+1 more)

### Community 66 - "utils/contentRating.ts"
Cohesion: 0.20
Nodes (18): BirthDatePicker(), buildPickerBounds(), clampIsoDate(), clampLocalDate(), createStyles(), BirthDatePickerHandle, BirthDatePickerProps, brazilianCalendar (+10 more)

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

### Community 68 - "avatarSignedUrlCache.ts"
Cohesion: 0.14
Nodes (10): AVATAR_SIGNED_URL_REFRESH_BUFFER_MS, AVATAR_SIGNED_URL_TTL_SECONDS, AVATARS_BUCKET, createSignedAvatarUrl(), pendingSignedAvatarUrlRequests, requestSignedAvatarUrl(), signedAvatarUrlCache, SignedAvatarUrlEntry (+2 more)

### Community 69 - "overrides"
Cohesion: 0.40
Nodes (5): minimatch, uuid, overrides, @expo/fingerprint, @expo/ngrok

### Community 70 - "tmdb.test.mts"
Cohesion: 0.25
Nodes (4): ProxyCall, root, signTestJwt(), toBase64Url()

### Community 72 - "recoveryService.ts"
Cohesion: 0.19
Nodes (16): requestPasswordReset(), requirePkceCrypto(), completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError(), getPasswordResetRedirectUrl(), invalidatePasswordRecovery() (+8 more)

### Community 73 - "progressIndexStore.test.mts"
Cohesion: 0.20
Nodes (5): IndexedStorageAdapter, root, SeriesProgressMap, FALLBACK_ICON_GLYPHS, getFallbackIconGlyph()

### Community 74 - "usePasswordRecovery.ts"
Cohesion: 0.25
Nodes (17): RecoveryLinkGuard(), stripRecoveryParamsFromWebUrl(), usePasswordRecovery(), UsePasswordRecoveryResult, getRecoveryHandle(), subscribeToRecovery(), buildRecoveryPayloadKey(), clearPendingRecoveryParams() (+9 more)

### Community 76 - "Funcionalidades"
Cohesion: 0.29
Nodes (7): Autenticação e Perfil, Catálogo e Busca, Funcionalidades, Gestão de Assinaturas, Minha Lista e Histórico de Sorteios, Roleta de Sorteio, Validação manual dos lembretes

### Community 77 - "progressIndexStore.ts"
Cohesion: 0.33
Nodes (6): EMPTY_INDEX, IndexedStorageAdapter, indexQueues, LocalProgressIndex, parseIndexPayload(), sanitizeIdList()

### Community 79 - "client.ts"
Cohesion: 0.29
Nodes (8): getSupabaseAccessToken(), getSupabaseAnonKey(), getSupabaseUrl(), CatalogRequestOptions, request(), sleepWithSignal(), CatalogBackendNotConfiguredError, CatalogRequestError

### Community 80 - "fetch-tmdb-artwork.mts"
Cohesion: 0.24
Nodes (10): artwork, doubts, findBest(), isBearer, KEY, Match, normalize(), score() (+2 more)

### Community 81 - "brandWordmark.test.mts"
Cohesion: 0.11
Nodes (9): darkColors, lightColors, ResolvedThemeMode, output, wellKnown, contrastRatio(), relativeLuminance(), srgbChannelToLinear() (+1 more)

### Community 83 - "useDailyTitles.ts"
Cohesion: 0.60
Nodes (4): useDailyTitles(), getLocalDayNumber(), hashTitleId(), selectDailyTitles()

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 622 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `useThemedStyles` to `useAuth`, `Theme`, `dependencies`, `useMyList.ts`, `app/_layout.tsx`, `useTheme`, `DrawRoulettePhase.tsx`, `sheetDragGesture.ts`, `(tabs)/index.tsx`, `media.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `secureStore.ts`, `react`, `supabase.ts`, `streamingLinks.ts`, `renewalReminders.ts`, `react-native`, `catalog.ts`, `subscription.ts`, `useProfile.ts`, `AuthContext.tsx`, `useAuth`, `(tabs)/_layout.tsx`, `titleLookup.ts`, `package.json`, `ModalPortal.tsx`, `avatarPickerService.ts`, `utils/contentRating.ts`, `recoveryService.ts`, `usePasswordRecovery.ts`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useThemedStyles` be split into smaller, more focused modules?**
  _Cohesion score 0.05792759051186017 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `useThemedStyles`, `useAuth`, `Theme`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `useMyList.test.mts`, `progress/useSeriesProgress.ts`, `useTheme`, `titleRating.ts`, `DrawRoulettePhase.tsx`, `sheetDragGesture.ts`, `(tabs)/index.tsx`, `media.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `useTitleDetailsController.test.mts`, `react-native`, `catalog.ts`, `subscription.ts`, `useProfile.ts`, `passwordRecovery.test.mts`, `AuthContext.tsx`, `useAuth`, `(tabs)/_layout.tsx`, `package.json`, `ModalPortal.tsx`, `utils/contentRating.ts`, `usePasswordRecovery.ts`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Should `useAuth` be split into smaller, more focused modules?**
  _Cohesion score 0.11581920903954802 - nodes in this community are weakly interconnected._
- **Why does `useTheme()` connect `useTheme` to `useThemedStyles`, `useAuth`, `utils/contentRating.ts`, `Theme`, `app/_layout.tsx`, `react-native`, `titleRating.ts`, `DrawRoulettePhase.tsx`, `(tabs)/index.tsx`, `(tabs)/_layout.tsx`, `react`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._
- **Should `avatarValidation.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13636363636363635 - nodes in this community are weakly interconnected._