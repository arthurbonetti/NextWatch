# Graph Report - NextWatch  (2026-12-08)

## Corpus Check
- 324 files · ~182,853 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: .ttf 6, .example 1, (none) 1)

## Summary
- 2060 nodes · 7230 edges · 92 communities (79 shown, 13 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 169 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `59b1102f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ThemeContext.tsx
- useAuth
- avatarValidation.ts
- @expo/vector-icons
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- app/_layout.tsx
- useDrawHistory.test.mts
- tmdb/index.ts
- progress/useSeriesProgress.ts
- useTheme
- titleRating.ts
- DrawRoulettePhase.tsx
- NextWatch
- SubscriptionEditorModal.tsx
- supabase.ts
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
- types/auth.ts
- useTitleDetailsController.test.mts
- WatchedTitleCard.tsx
- ref_node_assert
- streamingLinks.ts
- renewalReminders.ts
- react-native
- cache.ts
- react-native
- catalog.ts
- subscription.ts
- AGENTS.md — NextWatch
- quota.ts
- useProfile.ts
- params.ts
- passwordRecovery.test.mts
- sessionLifecycle.ts
- media.ts
- useRouletteFlow.test.mts
- avatarStorageService.ts
- ratingSummaries.test.mts
- ContentRatingSection.tsx
- subscriptionForm.ts
- titleLookup.ts
- sync-streaming-plans/index.ts
- package.json
- TrailerEmbed.tsx
- avatarPickerService.ts
- useTitleDurations.ts
- utils/contentRating.ts
- android
- avatarSignedUrlCache.ts
- overrides
- tmdb.test.mts
- recoveryService.ts
- useProfile.test.mts
- usePasswordRecovery.ts
- linking.ts
- useAuth
- WebViewErrorBoundary
- expo-build-properties@~57.0.24
- fetch-tmdb-artwork.mts
- brandWordmark.test.mts
- dropdownPlacement.ts
- expo-constants@~57.0.25
- expo-blur
- expo-crypto
- expo-image-picker
- expo-secure-store
- expo-status-bar@~57.0.1
- react-native-webview

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 131 edges
2. `useTheme()` - 127 edges
3. `AppText()` - 124 edges
4. `react-native` - 105 edges
5. `react` - 97 edges
6. `Theme` - 68 edges
7. `useAuth()` - 63 edges
8. `MediaTitle` - 55 edges
9. `@expo/vector-icons` - 42 edges
10. `react-native-reanimated` - 41 edges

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

## Communities (92 total, 13 thin omitted)

### Community 0 - "ThemeContext.tsx"
Cohesion: 0.10
Nodes (25): AppTextProps, createStyles(), textStyle, BirthDatePicker(), createStyles(), PickerInputElement, createStyles(), DRAW_ACTION_LABELS (+17 more)

### Community 1 - "useAuth"
Cohesion: 0.11
Nodes (43): createStyles(), LoginScreen(), createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), AppButton(), AppButtonProps (+35 more)

### Community 2 - "avatarValidation.ts"
Cohesion: 0.13
Nodes (24): AllowedAvatarExtension, AllowedAvatarMimeType, AVATAR_HEADER_PEEK_BYTES, decodeBase64PrefixToBytes(), decodeBase64ToBytes(), detectAvatarImageFormat(), estimateBase64ByteLength(), extractAvatarImageDimensions() (+16 more)

### Community 3 - "@expo/vector-icons"
Cohesion: 0.11
Nodes (47): createStyles(), TitleDetailsScreen(), AppText(), ServiceLogoList, createStyles(), createStyles(), MediaTitleCard, MediaTitleCardProps (+39 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (33): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+25 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.14
Nodes (26): EMPTY_SUBSCRIPTIONS, prepareSubscriptionChange(), SubscriptionChange, SubscriptionData, useSubscriptions(), deleteSubscription(), fetchSubscriptions(), isSubscription() (+18 more)

### Community 6 - "dependencies"
Cohesion: 0.08
Nodes (24): dependencies, expo-font@~57.0.4, expo-image@~57.0.5, expo-image-manipulator@~57.0.22, expo-linear-gradient@~57.0.2, expo-linking@~57.0.14, expo-notifications@~57.0.26, expo-router@~57.0.32 (+16 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.11
Nodes (41): sanitizeHexColor(), actionSequencer, applyPendingActionsOverlay(), deriveClientEventIdFromKey(), drawHistoryPendingActionsStore, drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY (+33 more)

### Community 8 - "package.json"
Cohesion: 0.13
Nodes (15): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, jsdom@^29.1.1, @types/react@~19.2.4 (+7 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.21
Nodes (14): corsHeaders, isJsonObject(), jsonResponse(), readJsonBody(), decodeJwtPayload(), extractBearerToken(), hasValidClaims(), verifySessionJwt() (+6 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.18
Nodes (15): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+7 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.17
Nodes (14): APP_FONTS, RootLayout(), RootLayoutShell(), styles, unstable_settings, ModalPortalProvider(), FONT_NAMES, RenewalRemindersProvider() (+6 more)

### Community 12 - "useDrawHistory.test.mts"
Cohesion: 0.07
Nodes (29): storage, act(), hookHarness(), memoryStorage(), registerHookMocks(), root, waitFor(), mediaFixture() (+21 more)

### Community 13 - "tmdb/index.ts"
Cohesion: 0.08
Nodes (50): TMDB_ARTWORK, TmdbArtwork, buildStaticFallbackCatalog(), fetchAllCatalogForProviders(), getDevCatalogMetrics(), recordCatalogFetchStart(), MAX_PAGES_PER_ENDPOINT, MAX_SEARCH_QUERY_LENGTH (+42 more)

### Community 14 - "progress/useSeriesProgress.ts"
Cohesion: 0.12
Nodes (37): BASE_STORAGE_KEY, EMPTY_MAP, PENDING_SYNC_PREFIX, seriesProgressStorage, EMPTY_IDS, enqueueLegacyReconcileTask(), legacyReconciledCache, legacyReconciledStorage (+29 more)

### Community 15 - "useTheme"
Cohesion: 0.10
Nodes (38): OnboardingLayout(), AppIcon(), AppIconProps, ensureMaterialFontLoaded(), fontListeners, FontLoadStatus, isMaterialFontReady(), MATERIAL_FONT_FAMILY (+30 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.14
Nodes (24): usePersonalRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummary(), getPersonalRatingCacheVersion(), getPersonalRatingStorageKey(), pendingWrites, personalRatingStorage, readCachedPersonalRating() (+16 more)

### Community 17 - "DrawRoulettePhase.tsx"
Cohesion: 0.12
Nodes (22): NextWatchWordmarkProps, WORDMARK_ASPECT_RATIO, getArtworkUri(), TitleArtwork, TitleArtworkProps, buildReelItems(), createStyles(), DrawRoulettePhase() (+14 more)

### Community 18 - "NextWatch"
Cohesion: 0.08
Nodes (23): Arquitetura do NextWatch, Dados, autenticação e sessões, Lembretes de renovação, 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil (+15 more)

### Community 19 - "SubscriptionEditorModal.tsx"
Cohesion: 0.14
Nodes (24): createStyles(), OnboardingIndexScreen(), createStyles(), SubscriptionsScreen(), createStyles(), getServiceInitials(), SERVICE_LOGO_SIZES, ServiceLogo (+16 more)

### Community 20 - "supabase.ts"
Cohesion: 0.08
Nodes (45): Encerramento das migrações legadas, clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), SecureStore, Slot, SupabaseSecureStorage (+37 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.09
Nodes (38): progressIndexStore, asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), createVersionedStorage(), readStorageFlag(), Item, Op (+30 more)

### Community 22 - "sheetDragGesture.ts"
Cohesion: 0.09
Nodes (28): FocusTarget, getTabStops(), ModalFocusRef, ModalPortalHost(), ModalPortalProps, PortalActions, PortalActionsContext, PortalEntry (+20 more)

### Community 23 - "Prioridade média"
Cohesion: 0.13
Nodes (22): DbSeriesProgressRow, EMPTY_MAP, fetchAllWatchedProgress(), fetchAllWatchedProgressIds(), fetchWatchedProgressIdsPage(), fetchWatchedProgressPage(), mockControl, RecordedQuery (+14 more)

### Community 24 - "react"
Cohesion: 0.09
Nodes (49): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), HomeScreen() (+41 more)

### Community 25 - "media.ts"
Cohesion: 0.18
Nodes (20): 3. Invariantes Críticas de Negócio (Regras de Ouro), EMPTY_STRINGS, EMPTY_TITLES, useCatalogSearch(), EMPTY_EPISODES, useVisibleCatalogTitles(), ContentPreferences, useContentRating() (+12 more)

### Community 26 - "authService.ts"
Cohesion: 0.11
Nodes (33): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), authAttemptTimestamps, AuthChangeEvent (+25 more)

### Community 27 - "useNetworkStatus.ts"
Cohesion: 0.31
Nodes (8): readWebOnlineStatus(), useNetworkStatus(), AppStateLike, NativeNetworkModule, NativeNetworkSubscription, NetworkStateLike, resolveNetworkOnlineStatus(), subscribeNativeConnectivity()

### Community 28 - "RenewalRemindersContext.tsx"
Cohesion: 0.17
Nodes (19): initialStatus, NativeRenewalRemindersProvider(), RemindersContext, RemindersContextValue, ReminderStatus, StartupNotificationPermissionOnly(), clearForeignReminders(), clearRemindersForSessionChange() (+11 more)

### Community 29 - "catalogRepo.ts"
Cohesion: 0.23
Nodes (21): useSaveContentRating(), attachAbortSignal(), CatalogPageQueryParams, CatalogTitleRow, createAbortError(), emptyCatalogSummary(), fetchCatalogPage(), fetchCatalogSummary() (+13 more)

### Community 30 - "edit-profile.tsx"
Cohesion: 0.18
Nodes (20): AvatarChoice, createStyles(), EditProfileForm(), computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps, styles, createStyles() (+12 more)

### Community 31 - "signupOnboarding.ts"
Cohesion: 0.32
Nodes (11): clearPendingOnboardingUserId(), PENDING_ONBOARDING_STORAGE_KEY, readPendingOnboardingUserId(), writePendingOnboardingUserId(), initializeUserProfile(), prepareSignupOnboarding(), restoreSignupOnboarding(), extractFirstName() (+3 more)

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

### Community 37 - "types/auth.ts"
Cohesion: 0.12
Nodes (16): root, AuthSession, AuthStatus, getPasswordValidationError(), isStrongPassword(), isValidAuthUser(), LoginCredentials, MAX_EMAIL_LENGTH (+8 more)

### Community 38 - "useTitleDetailsController.test.mts"
Cohesion: 0.10
Nodes (30): catalogHooks, details, detailsCalls, detailsGate, episodes, episodesCalls, episodesGate, openedServices (+22 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.13
Nodes (19): DrawResultPhaseProps, TitleDetailsModalProps, createStyles(), WatchedTitleCardProps, root, DrawAction, DrawHistoryEntry, VALID_ACTIONS (+11 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.07
Nodes (14): modules, root, session, root, root, IndexedStorageAdapter, root, SeriesProgressMap (+6 more)

### Community 41 - "streamingLinks.ts"
Cohesion: 0.10
Nodes (35): AFFILIATE_REDIRECT_HOSTS, AniListResponse, applyHomepageFallback(), CacheEntry, DETAIL_PATH_PATTERNS, ExtractedOffers, extractOffersFromNode(), fetchStreamingLinksMap() (+27 more)

### Community 42 - "renewalReminders.ts"
Cohesion: 0.20
Nodes (16): matchesReminder(), PendingReminder, PlannedReminder, planRenewalReminders(), reconcileRenewalReminders(), ReconciliationInput, ReminderScheduler, RENEWAL_REMINDER_PREFIX (+8 more)

### Community 43 - "react-native"
Cohesion: 0.09
Nodes (37): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), BottomFadeScrim(), BottomFadeScrimProps, createStyles() (+29 more)

### Community 44 - "cache.ts"
Cohesion: 0.26
Nodes (14): buildCanonicalCacheKey(), getCatalogPayload(), getFromL1(), inFlightRequests, isL2CircuitOpen(), l1Cache, L1CacheEntry, loadCatalogPayload() (+6 more)

### Community 45 - "react-native"
Cohesion: 0.21
Nodes (16): SkeletonBox(), SkeletonBoxProps, createStyles(), EMPTY_EPISODE_NUMBERS, EpisodeRow, EpisodeRowProps, SeasonAccordion(), SeasonAccordionProps (+8 more)

### Community 46 - "catalog.ts"
Cohesion: 0.08
Nodes (47): EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES, getAllGenres(), getDrawGenres(), KIND_ICONS, MEDIA_KINDS (+39 more)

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
Cohesion: 0.12
Nodes (28): AVATAR_PRESET_IDS, AVATAR_PRESETS, AvatarPresetId, AvatarPresetOption, AvatarPresetSources, isAvatarPresetId(), isAvatarType(), PRESET_ID_SET (+20 more)

### Community 51 - "params.ts"
Cohesion: 0.22
Nodes (9): ALLOWED_APPEND_TOKENS, ALLOWED_ENDPOINT_REGEX, DETAIL_PARAMS, DISCOVER_PARAMS, getParamRules(), LANGUAGE_PARAMS, PAGE_PARAMS, parseParams() (+1 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.12
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 53 - "sessionLifecycle.ts"
Cohesion: 0.33
Nodes (6): registerSessionUserChangeHandler(), runHandlers(), runSessionUserChangeHandlers(), SessionHandler, signOutHandlers, userChangeHandlers

### Community 54 - "media.ts"
Cohesion: 0.11
Nodes (34): getTitleAverageRating(), getTitleServices(), ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter, SortOption, useExploreCatalog(), CatalogPageResult (+26 more)

### Community 55 - "useRouletteFlow.test.mts"
Cohesion: 0.11
Nodes (17): catalog, DrawRequest, DrawResult, marked, movie, otherGenre, progressTitleIds, recorded (+9 more)

### Community 56 - "avatarStorageService.ts"
Cohesion: 0.34
Nodes (16): useProfile(), invalidateFailedAvatarUrl(), invalidateSignedAvatarUrl(), resolveSignedAvatarUrl(), AVATAR_UPLOAD_CACHE_CONTROL, deleteCustomAvatar(), enqueuePendingAvatarDeletion(), getPendingDeletesKey() (+8 more)

### Community 57 - "ratingSummaries.test.mts"
Cohesion: 0.17
Nodes (12): useTitleRatingSummaries(), mockControl, MockQueryCall, root, ActiveBatch, computeWindowedSlice(), createRatingSummaryBatchCoordinator(), extractVisibleIndexRange() (+4 more)

### Community 58 - "ContentRatingSection.tsx"
Cohesion: 0.18
Nodes (16): CollapsibleSectionProps, styles, createStyles(), ExpandableBody(), ExpandableBodyProps, ExpandableText(), ExpandableTextProps, createStyles() (+8 more)

### Community 59 - "subscriptionForm.ts"
Cohesion: 0.20
Nodes (13): SUBSCRIPTION_PROVIDER_NAMES, SubscriptionPriceMode, ALLOWED_PROVIDER_NAMES, buildValidatedSubscription(), BuildValidatedSubscriptionInput, BuildValidatedSubscriptionResult, generateSubscriptionId(), MAX_SUBSCRIPTION_PRICE (+5 more)

### Community 60 - "titleLookup.ts"
Cohesion: 0.15
Nodes (42): getSessionQueryCacheVersion(), queryClient, getSupabaseAccessToken(), getSupabaseAnonKey(), getSupabaseUrl(), CatalogRequestOptions, createAbortError(), hasCatalogBackend() (+34 more)

### Community 61 - "sync-streaming-plans/index.ts"
Cohesion: 0.15
Nodes (17): authorizeRequest(), constantTimeEqual(), ExistingPlanRow, fetchExternalFeedByProvider(), isJsonObject(), LIVE_SOURCES, parseAppleTvHtml(), parseBrlPrice() (+9 more)

### Community 62 - "package.json"
Cohesion: 0.11
Nodes (18): allowScripts, unrs-resolver@1.12.2, expo-haptics@~57.0.3, expo-network@~57.0.3, react-dom@19.2.3, @react-native-async-storage/async-storage@2.2.0, react-native-screens@~4.26.0, react-native-web@~0.21.0 (+10 more)

### Community 63 - "TrailerEmbed.tsx"
Cohesion: 0.15
Nodes (19): ErrorBoundaryProps, ErrorBoundaryState, styles, TrailerEmbed(), TrailerEmbedProps, IFRAME_STYLE, TrailerEmbed(), createStyles() (+11 more)

### Community 64 - "avatarPickerService.ts"
Cohesion: 0.25
Nodes (10): SelectedAvatarAsset, PhotoLibraryPermissionResult, pickAvatarAssetFromLibrary(), PickAvatarAssetResult, requestPhotoLibraryPermission(), computeAvatarResizeTarget(), MAX_AVATAR_DIMENSION, MAX_AVATAR_SOURCE_BYTES (+2 more)

### Community 65 - "useTitleDurations.ts"
Cohesion: 0.40
Nodes (8): isSerialTitle(), hasStaleAnimeSeasonDuration(), needsDurationResolution(), useTitleDurationPrefetch(), useTitlesDurations(), useTitleSeriesMetadata(), useTitleTotalEpisodes(), TvProgressMetadata

### Community 66 - "utils/contentRating.ts"
Cohesion: 0.20
Nodes (18): BirthDatePicker(), buildPickerBounds(), clampIsoDate(), clampLocalDate(), createStyles(), BirthDatePickerHandle, BirthDatePickerProps, brazilianCalendar (+10 more)

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

### Community 68 - "avatarSignedUrlCache.ts"
Cohesion: 0.13
Nodes (11): AVATAR_SIGNED_URL_REFRESH_BUFFER_MS, AVATAR_SIGNED_URL_TTL_SECONDS, AVATARS_BUCKET, createSignedAvatarUrl(), lastImageErrorRefresh, pendingSignedAvatarUrlRequests, requestSignedAvatarUrl(), signedAvatarUrlCache (+3 more)

### Community 69 - "overrides"
Cohesion: 0.40
Nodes (5): minimatch, uuid, overrides, @expo/fingerprint, @expo/ngrok

### Community 70 - "tmdb.test.mts"
Cohesion: 0.25
Nodes (4): ProxyCall, root, signTestJwt(), toBase64Url()

### Community 72 - "recoveryService.ts"
Cohesion: 0.23
Nodes (15): requestPasswordReset(), completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError(), getPasswordResetRedirectUrl(), invalidatePasswordRecovery(), listeners (+7 more)

### Community 73 - "useProfile.test.mts"
Cohesion: 0.22
Nodes (7): EditProfileScreen(), UpsertUserProfileInput, UserProfileRecord, deletions, record, user, writes

### Community 74 - "usePasswordRecovery.ts"
Cohesion: 0.25
Nodes (17): RecoveryLinkGuard(), stripRecoveryParamsFromWebUrl(), usePasswordRecovery(), UsePasswordRecoveryResult, getRecoveryHandle(), subscribeToRecovery(), buildRecoveryPayloadKey(), clearPendingRecoveryParams() (+9 more)

### Community 76 - "linking.ts"
Cohesion: 0.21
Nodes (18): getMetacriticScore(), useTitleById(), useSeasonEpisodes(), useTitleDetails(), useTitleDetailsController(), getCachedStreamingPageUrl(), getCacheKey(), prefetchStreamingPageUrls() (+10 more)

### Community 77 - "useAuth"
Cohesion: 0.60
Nodes (4): useAuth(), useTitlesByIds(), useProfileSummary(), UseProfileSummaryOptions

### Community 80 - "fetch-tmdb-artwork.mts"
Cohesion: 0.24
Nodes (10): artwork, doubts, findBest(), isBearer, KEY, Match, normalize(), score() (+2 more)

### Community 81 - "brandWordmark.test.mts"
Cohesion: 0.11
Nodes (9): darkColors, lightColors, ResolvedThemeMode, output, wellKnown, contrastRatio(), relativeLuminance(), srgbChannelToLinear() (+1 more)

### Community 82 - "dropdownPlacement.ts"
Cohesion: 0.33
Nodes (5): computeDropdownPlacement(), DropdownAnchorRect, DropdownPlacementInput, DropdownPlacementResult, DropdownVerticalPlacement

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 641 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `ThemeContext.tsx`, `useAuth`, `@expo/vector-icons`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `useDrawHistory.test.mts`, `progress/useSeriesProgress.ts`, `useTheme`, `titleRating.ts`, `DrawRoulettePhase.tsx`, `SubscriptionEditorModal.tsx`, `sheetDragGesture.ts`, `media.ts`, `authService.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `edit-profile.tsx`, `useTitleDetailsController.test.mts`, `WatchedTitleCard.tsx`, `react-native`, `react-native`, `catalog.ts`, `subscription.ts`, `useProfile.ts`, `passwordRecovery.test.mts`, `media.ts`, `ContentRatingSection.tsx`, `package.json`, `TrailerEmbed.tsx`, `useTitleDurations.ts`, `utils/contentRating.ts`, `useProfile.test.mts`, `usePasswordRecovery.ts`, `linking.ts`, `useAuth`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ThemeContext.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10227272727272728 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `react-native` to `ThemeContext.tsx`, `useAuth`, `@expo/vector-icons`, `dependencies`, `useMyList.ts`, `app/_layout.tsx`, `useTheme`, `DrawRoulettePhase.tsx`, `SubscriptionEditorModal.tsx`, `supabase.ts`, `sheetDragGesture.ts`, `react`, `media.ts`, `authService.ts`, `useNetworkStatus.ts`, `RenewalRemindersContext.tsx`, `edit-profile.tsx`, `WatchedTitleCard.tsx`, `react-native`, `subscription.ts`, `useProfile.ts`, `media.ts`, `ContentRatingSection.tsx`, `titleLookup.ts`, `package.json`, `TrailerEmbed.tsx`, `avatarPickerService.ts`, `utils/contentRating.ts`, `recoveryService.ts`, `usePasswordRecovery.ts`, `linking.ts`?**
  _High betweenness centrality (0.083) - this node is a cross-community bridge._
- **Should `useAuth` be split into smaller, more focused modules?**
  _Cohesion score 0.11152882205513784 - nodes in this community are weakly interconnected._
- **Why does `MediaTitle` connect `media.ts` to `ThemeContext.tsx`, `@expo/vector-icons`, `useDrawHistory.ts`, `useMyList.ts`, `useDrawHistory.test.mts`, `tmdb/index.ts`, `useTheme`, `DrawRoulettePhase.tsx`, `react`, `catalogRepo.ts`, `useTitleDetailsController.test.mts`, `WatchedTitleCard.tsx`, `catalog.ts`, `media.ts`, `useRouletteFlow.test.mts`, `titleLookup.ts`, `useTitleDurations.ts`, `tmdb.test.mts`, `linking.ts`, `useAuth`, `fetch-tmdb-artwork.mts`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `avatarValidation.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12941176470588237 - nodes in this community are weakly interconnected._