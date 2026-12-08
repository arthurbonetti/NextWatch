# Graph Report - NextWatch  (2026-12-08)

## Corpus Check
- 308 files · ~171,271 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: .example 1, (none) 1, .zip 1)

## Summary
- 1958 nodes · 6958 edges · 86 communities (74 shown, 12 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 151 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `91376c64`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- useThemedStyles
- useAuth
- avatarValidation.ts
- TitleDetailCard.tsx
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- app/_layout.tsx
- useMyList.test.mts
- titleDetails.ts
- progress/useSeriesProgress.ts
- tmdb/index.ts
- titleRating.ts
- DrawRoulettePhase.tsx
- NextWatch
- useTitleDetailsController.ts
- react-native
- offlineStore.ts
- AnimatedModalShell.tsx
- Prioridade média
- (tabs)/index.tsx
- media.ts
- authService.ts
- fetch-tmdb-artwork.mts
- ThemeContext.tsx
- secureStore.ts
- HeaderAvatar.tsx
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
- SubscriptionEditorModal.tsx
- DrawFiltersPhase.tsx
- cache.ts
- catalogRepo.ts
- catalog.ts
- catalogSearch.ts
- useExploreCatalog.ts
- quota.ts
- useProfile.ts
- params.ts
- passwordRecovery.test.mts
- AuthContext.tsx
- types/auth.ts
- useRouletteFlow.test.mts
- avatarStorageService.ts
- useAuth
- app/_layout.tsx
- catalogFetch.ts
- hasCatalogBackend
- sync-streaming-plans/index.ts
- package.json
- ServiceLogo.tsx
- avatarPickerService.ts
- useDrawHistory.test.mts
- utils/contentRating.ts
- android
- avatarSignedUrlCache.ts
- overrides
- withSupabaseClient
- recoveryService.ts
- progressIndexStore.test.mts
- Arquitetura do NextWatch
- expo-build-properties@~57.0.24
- expo-constants@~57.0.25
- expo-crypto
- expo-font
- @expo-google-fonts/fraunces
- expo-notifications
- expo-secure-store
- expo-splash-screen
- react-native-web@~0.21.0

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 127 edges
2. `useTheme()` - 125 edges
3. `AppText()` - 122 edges
4. `react-native` - 102 edges
5. `react` - 92 edges
6. `Theme` - 66 edges
7. `useAuth()` - 62 edges
8. `MediaTitle` - 55 edges
9. `AppIcon()` - 45 edges
10. `@expo/vector-icons` - 41 edges

## Surprising Connections (you probably didn't know these)
- `Catálogo e Busca` --references--> `searchCatalogTitles()`  [INFERRED]
  README.md → services/tmdb/search.ts
- `Encerramento das migrações legadas` --references--> `useReconcileLegacyRouletteWatched()`  [INFERRED]
  docs/LEGACY_DEPRECATION.md → hooks/progress/useLegacyRouletteReconcile.ts
- `Arquitetura do NextWatch` --references--> `useRouletteFlow()`  [INFERRED]
  docs/ARCHITECTURE.md → hooks/useRouletteFlow.ts
- `Arquitetura do NextWatch` --references--> `useTitleDetailsController()`  [INFERRED]
  docs/ARCHITECTURE.md → hooks/useTitleDetailsController.ts
- `Encerramento das migrações legadas` --references--> `clearLegacyStorage()`  [INFERRED]
  docs/LEGACY_DEPRECATION.md → services/secureStore.ts

## Import Cycles
- None detected.

## Communities (86 total, 12 thin omitted)

### Community 0 - "useThemedStyles"
Cohesion: 0.10
Nodes (42): OnboardingLayout(), createStyles(), TitleDetailsScreen(), BackButton(), BackButtonProps, createStyles(), ConfettiParticle(), ConfettiSpec (+34 more)

### Community 1 - "useAuth"
Cohesion: 0.11
Nodes (50): createStyles(), LoginScreen(), createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), createStyles(), EditProfileScreen() (+42 more)

### Community 2 - "avatarValidation.ts"
Cohesion: 0.14
Nodes (22): AllowedAvatarExtension, AllowedAvatarMimeType, AVATAR_HEADER_PEEK_BYTES, decodeBase64PrefixToBytes(), decodeBase64ToBytes(), detectAvatarImageFormat(), estimateBase64ByteLength(), extractAvatarImageDimensions() (+14 more)

### Community 3 - "TitleDetailCard.tsx"
Cohesion: 0.07
Nodes (64): AppIcon(), AppIconProps, ensureMaterialFontLoaded(), fontListeners, FontLoadStatus, isMaterialFontReady(), MATERIAL_FONT_FAMILY, notifyFontListeners() (+56 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (33): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+25 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.15
Nodes (24): NativeRenewalRemindersProvider(), EMPTY_SUBSCRIPTIONS, prepareSubscriptionChange(), SubscriptionChange, SubscriptionData, useSubscriptions(), fetchSubscriptions(), isSubscription() (+16 more)

### Community 6 - "dependencies"
Cohesion: 0.08
Nodes (25): dependencies, expo-blur@~57.0.3, @expo-google-fonts/plus-jakarta-sans@^0.4.2, expo-haptics@~57.0.3, expo-image@~57.0.5, expo-image-picker@~57.0.22, expo-linear-gradient@~57.0.2, expo-linking@~57.0.14 (+17 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.18
Nodes (22): sanitizeHexColor(), drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY, generateLocalEntryId(), isPendingInsert(), parseHistoryData(), PendingInsert (+14 more)

### Community 8 - "package.json"
Cohesion: 0.13
Nodes (15): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, jsdom@^29.1.1, @types/react@~19.2.4 (+7 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.21
Nodes (14): corsHeaders, isJsonObject(), jsonResponse(), readJsonBody(), decodeJwtPayload(), extractBearerToken(), hasValidClaims(), verifySessionJwt() (+6 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.15
Nodes (15): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+7 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.27
Nodes (16): RecoveryLinkGuard(), stripRecoveryParamsFromWebUrl(), usePasswordRecovery(), UsePasswordRecoveryResult, getRecoveryHandle(), subscribeToRecovery(), buildRecoveryPayloadKey(), clearPendingRecoveryParams() (+8 more)

### Community 12 - "useMyList.test.mts"
Cohesion: 0.09
Nodes (19): storage, act(), hookHarness(), memoryStorage(), registerHookMocks(), root, waitFor(), openedNativeUrls (+11 more)

### Community 13 - "titleDetails.ts"
Cohesion: 0.13
Nodes (31): TMDB_ARTWORK, TmdbArtwork, getSessionQueryCacheVersion(), queryClient, extractBrCertification(), extractRegularTmdbSeasons(), FINISHED_TV_STATUSES, formatEpisodesCount() (+23 more)

### Community 14 - "progress/useSeriesProgress.ts"
Cohesion: 0.12
Nodes (38): BASE_STORAGE_KEY, EMPTY_MAP, PENDING_SYNC_PREFIX, progressIndexStore, seriesProgressStorage, EMPTY_IDS, enqueueLegacyReconcileTask(), legacyReconciledCache (+30 more)

### Community 15 - "tmdb/index.ts"
Cohesion: 0.14
Nodes (29): MAX_PAGES_PER_ENDPOINT, MAX_SEARCH_QUERY_LENGTH, PROGRESSIVE_BATCH_EMIT_INTERVAL, REQUEST_CONCURRENCY, REQUEST_TIMEOUT_MS, SAFE_YOUTUBE_KEY_REGEX, TMDB_STATUS_LABELS, extractProvidersFromDetails() (+21 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.16
Nodes (21): usePersonalRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummary(), getPersonalRatingCacheVersion(), getPersonalRatingStorageKey(), pendingWrites, personalRatingStorage, readCachedPersonalRating() (+13 more)

### Community 17 - "DrawRoulettePhase.tsx"
Cohesion: 0.11
Nodes (30): getArtworkUri(), TitleArtwork, TitleArtworkProps, createStyles(), DRAW_ACTION_LABELS, DrawHistoryCard, DrawHistoryCardProps, getActionMeta() (+22 more)

### Community 18 - "NextWatch"
Cohesion: 0.10
Nodes (20): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil, Build Android (EAS), Catálogo e Busca, Configuração e Instalação (+12 more)

### Community 19 - "useTitleDetailsController.ts"
Cohesion: 0.19
Nodes (19): createStyles(), WatchedTitleCard, WatchedTitleCardProps, isSerialTitle(), applyTitleWatchedState(), buildWatchedTitleIdsOrdered(), computeMyListsCounts(), countWatchedSeriesEpisodes() (+11 more)

### Community 20 - "react-native"
Cohesion: 0.11
Nodes (26): AppTextProps, createStyles(), resolveFontFamily(), textStyle, BirthDatePickerHandle, BirthDatePickerProps, BirthDatePicker(), createStyles() (+18 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.07
Nodes (56): asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), Item, Op, createOperationSequencer(), createPendingListStore(), flush() (+48 more)

### Community 22 - "AnimatedModalShell.tsx"
Cohesion: 0.09
Nodes (28): FocusTarget, getTabStops(), ModalFocusRef, ModalPortalHost(), ModalPortalProps, PortalActions, PortalActionsContext, PortalEntry (+20 more)

### Community 23 - "Prioridade média"
Cohesion: 0.12
Nodes (27): DbMyListRow, fetchMyList(), fetchMyListPage(), mapRowToMediaTitle(), DbSeriesProgressRow, EMPTY_MAP, fetchAllWatchedProgress(), fetchAllWatchedProgressIds() (+19 more)

### Community 24 - "(tabs)/index.tsx"
Cohesion: 0.08
Nodes (62): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), HomeScreen() (+54 more)

### Community 25 - "media.ts"
Cohesion: 0.16
Nodes (15): EMPTY_EPISODES, queryKeys, TMDB_CACHE_GC_TIME, TMDB_CACHE_STALE_TIME, getCachedRichTitleDetails(), ProxyCall, root, signTestJwt() (+7 more)

### Community 26 - "authService.ts"
Cohesion: 0.14
Nodes (27): authAttemptTimestamps, AuthChangeEvent, changeUserPassword(), checkAuthRateLimit(), clearAuthSession(), clearLocalAuthSessionOnly(), formatSupabaseError(), loginWithCredentials() (+19 more)

### Community 27 - "fetch-tmdb-artwork.mts"
Cohesion: 0.10
Nodes (20): readWebOnlineStatus(), useNetworkStatus(), artwork, doubts, findBest(), isBearer, KEY, Match (+12 more)

### Community 28 - "ThemeContext.tsx"
Cohesion: 0.10
Nodes (26): ContentRatingBadge(), ContentRatingBadgeProps, createStyles(), images, createStyles(), FilterCountBadgeProps, createStyles(), NextWatchLogo() (+18 more)

### Community 29 - "secureStore.ts"
Cohesion: 0.22
Nodes (14): clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), SecureStore, Slot, SupabaseSecureStorage, CHUNK_MAX_BYTES (+6 more)

### Community 30 - "HeaderAvatar.tsx"
Cohesion: 0.16
Nodes (13): computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps, styles, HEADER_AVATAR_BORDER_WIDTH, HEADER_AVATAR_SIZE, AVATAR_PRESET_IDS, AVATAR_PRESETS (+5 more)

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

### Community 37 - "supabase.ts"
Cohesion: 0.20
Nodes (11): Encerramento das migrações legadas, deleteLegacyAuthTokens(), getSupabaseClient(), legacyOperation, migrateLegacySession(), migrateLegacySupabaseSession(), purgeLegacyAuthTokens(), resolvedUrl (+3 more)

### Community 38 - "useTitleDetailsController.test.mts"
Cohesion: 0.12
Nodes (17): catalogHooks, details, detailsCalls, detailsGate, episodes, episodesCalls, episodesGate, openedServices (+9 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.24
Nodes (11): root, areDrawHistoryCardPropsEqual(), areDrawHistoryEntriesEqual(), areMediaTitleCardFieldsEqual(), areMediaTitleCardPropsEqual(), areRatingSummariesEqual(), areStringArraysEqual(), areWatchedTitleCardPropsEqual() (+3 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.09
Nodes (13): modules, root, session, root, root, RpcCall, rpcCalls, UpdateCall (+5 more)

### Community 41 - "streamingLinks.ts"
Cohesion: 0.07
Nodes (50): PROVIDER_DEEP_LINKS, AFFILIATE_REDIRECT_HOSTS, AniListResponse, applyHomepageFallback(), CacheEntry, DETAIL_PATH_PATTERNS, ExtractedOffers, extractOffersFromNode() (+42 more)

### Community 42 - "SubscriptionEditorModal.tsx"
Cohesion: 0.06
Nodes (62): createStyles(), SubscriptionEditorModalProps, FALLBACK_STREAMING_PLANS, getDefaultPlanForProvider(), SUBSCRIPTION_PROVIDERS, initialStatus, RemindersContext, RemindersContextValue (+54 more)

### Community 43 - "DrawFiltersPhase.tsx"
Cohesion: 0.10
Nodes (34): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), BottomFadeScrim(), BottomFadeScrimProps, createStyles() (+26 more)

### Community 44 - "cache.ts"
Cohesion: 0.26
Nodes (14): buildCanonicalCacheKey(), getCatalogPayload(), getFromL1(), inFlightRequests, isL2CircuitOpen(), l1Cache, L1CacheEntry, loadCatalogPayload() (+6 more)

### Community 45 - "catalogRepo.ts"
Cohesion: 0.24
Nodes (20): attachAbortSignal(), CatalogPageQueryParams, CatalogTitleRow, createAbortError(), emptyCatalogSummary(), fetchCatalogPage(), fetchCatalogSummary(), fetchCatalogTitleById() (+12 more)

### Community 46 - "catalog.ts"
Cohesion: 0.09
Nodes (37): EXCLUDED_DRAW_GENRES, GENRE_ICONS, GENRES, getAllGenres(), getDrawGenres(), KIND_ICONS, MEDIA_KINDS, MIN_DRAW_RATING (+29 more)

### Community 47 - "catalogSearch.ts"
Cohesion: 0.23
Nodes (19): getTitleServices(), mergeTitleIntoCatalog(), searchCatalogTitles(), searchStaticCatalog(), normalizeSearchText(), buildTitleSearchIndex(), computeNameMatchScore(), EMPTY_WORD_SET (+11 more)

### Community 48 - "useExploreCatalog.ts"
Cohesion: 0.11
Nodes (26): floorToOneDecimal(), getTitleAverageRating(), ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter, SortOption, useExploreCatalog(), CatalogPageResult (+18 more)

### Community 49 - "quota.ts"
Cohesion: 0.33
Nodes (9): readPositiveIntEnv(), checkIngressQuota(), consumeLocalQuota(), consumeSharedQuota(), consumeUpstreamQuota(), LocalQuotaEntry, localRateLimits, logQuotaExceeded() (+1 more)

### Community 50 - "useProfile.ts"
Cohesion: 0.15
Nodes (25): isAvatarPresetId(), isAvatarType(), prepareAvatarUpload(), PrepareAvatarUploadResult, SelectedAvatarAsset, useProfile(), UserProfile, ValidatedProfileMutation (+17 more)

### Community 51 - "params.ts"
Cohesion: 0.22
Nodes (9): ALLOWED_APPEND_TOKENS, ALLOWED_ENDPOINT_REGEX, DETAIL_PARAMS, DISCOVER_PARAMS, getParamRules(), LANGUAGE_PARAMS, PAGE_PARAMS, parseParams() (+1 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.12
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 53 - "AuthContext.tsx"
Cohesion: 0.18
Nodes (17): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), RegistrationResult, invalidatePasswordRecovery() (+9 more)

### Community 54 - "types/auth.ts"
Cohesion: 0.14
Nodes (13): AuthSession, AuthStatus, isValidAuthUser(), LoginCredentials, MAX_EMAIL_LENGTH, MAX_NEW_PASSWORD_BYTES, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH (+5 more)

### Community 55 - "useRouletteFlow.test.mts"
Cohesion: 0.11
Nodes (17): catalog, DrawRequest, DrawResult, marked, movie, otherGenre, progressTitleIds, recorded (+9 more)

### Community 56 - "avatarStorageService.ts"
Cohesion: 0.37
Nodes (14): invalidateSignedAvatarUrl(), resolveSignedAvatarUrl(), AVATAR_UPLOAD_CACHE_CONTROL, deleteCustomAvatar(), enqueuePendingAvatarDeletion(), getPendingDeletesKey(), isStorageNotFoundError(), readPendingAvatarDeletions() (+6 more)

### Community 57 - "useAuth"
Cohesion: 0.20
Nodes (19): useAuth(), EMPTY_STRINGS, EMPTY_TITLES, CatalogStatus, useCatalog(), useCatalogSearch(), useTitleById(), useSeasonEpisodes() (+11 more)

### Community 58 - "app/_layout.tsx"
Cohesion: 0.17
Nodes (14): APP_FONTS, RootLayout(), RootLayoutShell(), styles, unstable_settings, ModalPortalProvider(), RenewalRemindersProvider(), normalizeColorScheme() (+6 more)

### Community 59 - "catalogFetch.ts"
Cohesion: 0.16
Nodes (17): CATALOG, getSupabaseAccessToken(), getSupabaseAnonKey(), getSupabaseUrl(), buildStaticFallbackCatalog(), fetchAllCatalogForProviders(), CatalogRequestOptions, getDevCatalogMetrics() (+9 more)

### Community 60 - "hasCatalogBackend"
Cohesion: 0.24
Nodes (22): useTitleQuickDetails(), hasStaleAnimeSeasonDuration(), needsDurationResolution(), useTitleDurationPrefetch(), useTitlesDurations(), useTitleSeriesMetadata(), useTitleTotalEpisodes(), createAbortError() (+14 more)

### Community 61 - "sync-streaming-plans/index.ts"
Cohesion: 0.15
Nodes (17): authorizeRequest(), constantTimeEqual(), ExistingPlanRow, fetchExternalFeedByProvider(), isJsonObject(), LIVE_SOURCES, parseAppleTvHtml(), parseBrlPrice() (+9 more)

### Community 62 - "package.json"
Cohesion: 0.11
Nodes (18): allowScripts, unrs-resolver@1.12.2, expo-image-manipulator@~57.0.22, expo-status-bar@~57.0.1, react-dom@19.2.3, @react-native-async-storage/async-storage@2.2.0, react-native-screens@~4.26.0, @supabase/supabase-js@^2.119.2 (+10 more)

### Community 63 - "ServiceLogo.tsx"
Cohesion: 0.43
Nodes (7): createStyles(), getServiceInitials(), ServiceLogo, ServiceLogoList, ServiceLogoListProps, ServiceLogoProps, getDynamicProviderLogo()

### Community 64 - "avatarPickerService.ts"
Cohesion: 0.26
Nodes (11): PhotoLibraryPermissionResult, pickAvatarAssetFromLibrary(), PickAvatarAssetResult, requestPhotoLibraryPermission(), computeAvatarResizeTarget(), isAllowedAvatarMimeType(), MAX_AVATAR_DIMENSION, MAX_AVATAR_SOURCE_BYTES (+3 more)

### Community 65 - "useDrawHistory.test.mts"
Cohesion: 0.18
Nodes (10): mediaFixture(), actionCalls, auth, clearCalls, clearResult, insertCalls, insertResult, remote (+2 more)

### Community 66 - "utils/contentRating.ts"
Cohesion: 0.23
Nodes (14): BirthDatePicker(), buildPickerBounds(), clampIsoDate(), clampLocalDate(), createStyles(), brazilianCalendar, CONTENT_RATINGS, formatBirthDateInput() (+6 more)

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

### Community 68 - "avatarSignedUrlCache.ts"
Cohesion: 0.13
Nodes (11): AVATAR_SIGNED_URL_REFRESH_BUFFER_MS, AVATAR_SIGNED_URL_TTL_SECONDS, AVATARS_BUCKET, createSignedAvatarUrl(), pendingSignedAvatarUrlRequests, requestSignedAvatarUrl(), signedAvatarUrlCache, SignedAvatarUrlEntry (+3 more)

### Community 69 - "overrides"
Cohesion: 0.40
Nodes (5): minimatch, uuid, overrides, @expo/fingerprint, @expo/ngrok

### Community 70 - "withSupabaseClient"
Cohesion: 0.26
Nodes (11): deleteMyListTitle(), mapMediaTitleToDbRow(), upsertMyListBatch(), DbJoinedPlan, DbStreamingPlanRow, DbSubscriptionRow, deleteSubscription(), MAX_MONTHLY_PRICE (+3 more)

### Community 72 - "recoveryService.ts"
Cohesion: 0.22
Nodes (10): completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError(), listeners, PrepareRecoveryResult, RecoveryAttempt, RecoverySessionHandle (+2 more)

### Community 73 - "progressIndexStore.test.mts"
Cohesion: 0.20
Nodes (5): IndexedStorageAdapter, root, SeriesProgressMap, FALLBACK_ICON_GLYPHS, getFallbackIconGlyph()

### Community 74 - "Arquitetura do NextWatch"
Cohesion: 0.67
Nodes (3): Arquitetura do NextWatch, Dados, autenticação e sessões, Lembretes de renovação

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 593 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react-native` to `useThemedStyles`, `useAuth`, `TitleDetailCard.tsx`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `useMyList.test.mts`, `progress/useSeriesProgress.ts`, `titleRating.ts`, `DrawRoulettePhase.tsx`, `useTitleDetailsController.ts`, `AnimatedModalShell.tsx`, `(tabs)/index.tsx`, `media.ts`, `fetch-tmdb-artwork.mts`, `ThemeContext.tsx`, `HeaderAvatar.tsx`, `useTitleDetailsController.test.mts`, `SubscriptionEditorModal.tsx`, `DrawFiltersPhase.tsx`, `catalog.ts`, `useExploreCatalog.ts`, `useProfile.ts`, `passwordRecovery.test.mts`, `AuthContext.tsx`, `useAuth`, `app/_layout.tsx`, `hasCatalogBackend`, `package.json`, `ServiceLogo.tsx`?**
  _High betweenness centrality (0.114) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useThemedStyles` be split into smaller, more focused modules?**
  _Cohesion score 0.09724238026124818 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `react-native` to `useThemedStyles`, `useAuth`, `TitleDetailCard.tsx`, `dependencies`, `useMyList.ts`, `app/_layout.tsx`, `titleDetails.ts`, `DrawRoulettePhase.tsx`, `useTitleDetailsController.ts`, `AnimatedModalShell.tsx`, `(tabs)/index.tsx`, `fetch-tmdb-artwork.mts`, `ThemeContext.tsx`, `secureStore.ts`, `HeaderAvatar.tsx`, `supabase.ts`, `streamingLinks.ts`, `SubscriptionEditorModal.tsx`, `DrawFiltersPhase.tsx`, `useExploreCatalog.ts`, `AuthContext.tsx`, `useAuth`, `app/_layout.tsx`, `package.json`, `ServiceLogo.tsx`, `avatarPickerService.ts`, `recoveryService.ts`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Should `useAuth` be split into smaller, more focused modules?**
  _Cohesion score 0.11061507936507936 - nodes in this community are weakly interconnected._
- **Why does `MediaTitle` connect `media.ts` to `TitleDetailCard.tsx`, `useDrawHistory.ts`, `useMyList.ts`, `useMyList.test.mts`, `titleDetails.ts`, `tmdb/index.ts`, `DrawRoulettePhase.tsx`, `useTitleDetailsController.ts`, `Prioridade média`, `(tabs)/index.tsx`, `fetch-tmdb-artwork.mts`, `useTitleDetailsController.test.mts`, `WatchedTitleCard.tsx`, `ref_node_assert`, `catalogRepo.ts`, `catalog.ts`, `catalogSearch.ts`, `useExploreCatalog.ts`, `useRouletteFlow.test.mts`, `useAuth`, `catalogFetch.ts`, `hasCatalogBackend`, `useDrawHistory.test.mts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `avatarValidation.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13636363636363635 - nodes in this community are weakly interconnected._