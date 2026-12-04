# Graph Report - NextWatch  (2026-12-04)

## Corpus Check
- 287 files · ~157,229 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 13 file(s) not represented in the graph (top: (none) 9, .example 1, .zip 1)

## Summary
- 1820 nodes · 6539 edges · 72 communities (61 shown, 11 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 143 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `95606a3c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- useTheme
- useAuth
- useProfile.ts
- useThemedStyles
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- tmdb-proxy/index.ts
- useMyList.ts
- app/_layout.tsx
- useRouletteFlow.test.mts
- useAuth
- progress/useSeriesProgress.ts
- tmdb/index.ts
- titleRating.ts
- react-native
- NextWatch
- useTitleDetailsController.ts
- react-native
- offlineStore.ts
- react
- Prioridade média
- (tabs)/_layout.tsx
- package.json
- authService.ts
- fetch-tmdb-artwork.mts
- ThemeContext.tsx
- secureStore.ts
- useThemedStyles
- AuthContext.tsx
- scripts
- tsconfig.json
- metro.config.js
- RenewalRemindersModule.kt
- sync-catalog/index.ts
- supabase.ts
- useTitleDetailsController.test.mts
- WatchedTitleCard.tsx
- ref_node_assert
- useExploreCatalog.ts
- renewalReminders.ts
- useHomeWelcomeTour.ts
- cache.ts
- catalogRepo.ts
- catalog.ts
- catalogSearch.ts
- Subscription
- quota.ts
- expo-network
- params.ts
- passwordRecovery.test.mts
- expo-blur
- expo-constants@~57.0.25
- react-native
- DrawRoulettePhase.tsx
- subscriptionForm.ts
- app/_layout.tsx
- sheetDragGesture.ts
- expo-haptics
- tmdb.test.mts
- subscription.ts
- expo-image-manipulator
- progressIndexStore.test.mts
- expo-notifications
- expo-secure-store
- android
- react-dom
- react-native-web@~0.21.0
- react-native-screens@~4.26.0

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 130 edges
2. `useTheme()` - 121 edges
3. `AppText()` - 118 edges
4. `react-native` - 106 edges
5. `react` - 88 edges
6. `Theme` - 64 edges
7. `useAuth()` - 57 edges
8. `MediaTitle` - 53 edges
9. `AppIcon()` - 45 edges
10. `@expo/vector-icons` - 42 edges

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

## Communities (72 total, 11 thin omitted)

### Community 0 - "useTheme"
Cohesion: 0.10
Nodes (45): AppIcon(), AppIconProps, ensureMaterialFontLoaded(), fontListeners, FontLoadStatus, isMaterialFontReady(), MATERIAL_FONT_FAMILY, notifyFontListeners() (+37 more)

### Community 1 - "useAuth"
Cohesion: 0.19
Nodes (23): createStyles(), LoginScreen(), SHOWCASE_SERVICES, createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), AppButton() (+15 more)

### Community 2 - "useProfile.ts"
Cohesion: 0.06
Nodes (78): isAvatarPresetId(), isAvatarType(), prepareAvatarUpload(), PrepareAvatarUploadResult, SelectedAvatarAsset, useProfile(), UserProfile, ValidatedProfileMutation (+70 more)

### Community 3 - "useThemedStyles"
Cohesion: 0.08
Nodes (52): createStyles(), TitleDetailsScreen(), AppText(), createStyles(), ExpandableBody(), ExpandableText(), SkeletonBox(), SkeletonBoxProps (+44 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (32): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, permissions (+24 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.14
Nodes (27): EMPTY_SUBSCRIPTIONS, prepareSubscriptionChange(), SubscriptionChange, SubscriptionData, useSubscriptions(), DbSubscriptionRow, deleteSubscription(), fetchSubscriptions() (+19 more)

### Community 6 - "dependencies"
Cohesion: 0.09
Nodes (23): dependencies, @expo-google-fonts/fraunces@^0.4.1, @expo-google-fonts/plus-jakarta-sans@^0.4.2, expo-image@~57.0.5, expo-linear-gradient@~57.0.2, expo-linking@~57.0.14, expo-router@~57.0.32, expo-splash-screen@~57.0.12 (+15 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.17
Nodes (24): sanitizeHexColor(), drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY, generateLocalEntryId(), isPendingInsert(), parseHistoryData(), PendingInsert (+16 more)

### Community 8 - "package.json"
Cohesion: 0.13
Nodes (15): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, jsdom@^29.1.1, @types/react@~19.2.4 (+7 more)

### Community 9 - "tmdb-proxy/index.ts"
Cohesion: 0.21
Nodes (13): corsHeaders, isJsonObject(), jsonResponse(), readJsonBody(), decodeJwtPayload(), extractBearerToken(), hasValidClaims(), verifySessionJwt() (+5 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.16
Nodes (14): isMediaTitle(), applyMyListOp(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListSequencer, myListStorage, parsePendingOp() (+6 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.15
Nodes (29): RecoveryLinkGuard(), stripRecoveryParamsFromWebUrl(), usePasswordRecovery(), UsePasswordRecoveryResult, completePasswordRecovery(), discard(), exchangedCodes, formatRecoveryPasswordError() (+21 more)

### Community 12 - "useRouletteFlow.test.mts"
Cohesion: 0.07
Nodes (37): storage, act(), hookHarness(), memoryStorage(), registerHookMocks(), root, waitFor(), mediaFixture() (+29 more)

### Community 13 - "useAuth"
Cohesion: 0.43
Nodes (6): OnboardingLayout(), useAuth(), useWatchedProgressSummary(), useMyList(), useProfileSummary(), UseProfileSummaryOptions

### Community 14 - "progress/useSeriesProgress.ts"
Cohesion: 0.09
Nodes (39): BASE_STORAGE_KEY, EMPTY_MAP, PENDING_SYNC_PREFIX, progressIndexStore, seriesProgressStorage, EMPTY_IDS, enqueueLegacyReconcileTask(), legacyReconciledCache (+31 more)

### Community 15 - "tmdb/index.ts"
Cohesion: 0.06
Nodes (116): CATALOG, TMDB_ARTWORK, TmdbArtwork, EMPTY_STRINGS, EMPTY_TITLES, CatalogStatus, useCatalogSearch(), useTitleById() (+108 more)

### Community 16 - "titleRating.ts"
Cohesion: 0.11
Nodes (32): usePersonalRating(), EMPTY_SUMMARY_SINGLETON, useTitleRatingSummaries(), useTitleRatingSummary(), getPersonalRatingCacheVersion(), getPersonalRatingStorageKey(), pendingWrites, personalRatingStorage (+24 more)

### Community 17 - "react-native"
Cohesion: 0.11
Nodes (42): createStyles(), DrawHistoryScreen(), HistoryFilter, createStyles(), ExploreScreen(), VIEWABILITY_CONFIG, createStyles(), HomeScreen() (+34 more)

### Community 18 - "NextWatch"
Cohesion: 0.10
Nodes (21): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil, Build Android (EAS), Catálogo e Busca, Configuração e Instalação (+13 more)

### Community 19 - "useTitleDetailsController.ts"
Cohesion: 0.15
Nodes (28): createStyles(), WatchedTitleCard, WatchedTitleCardProps, getMetacriticScore(), isSerialTitle(), progressMutationScope(), useSeriesProgress(), useWatchedProgressIds() (+20 more)

### Community 20 - "react-native"
Cohesion: 0.14
Nodes (18): AppTextProps, createStyles(), resolveFontFamily(), textStyle, CollapsibleSectionProps, styles, ExpandableBodyProps, ExpandableTextProps (+10 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.07
Nodes (56): asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), Item, Op, createOperationSequencer(), createPendingListStore(), flush() (+48 more)

### Community 22 - "react"
Cohesion: 0.06
Nodes (58): createStyles(), FilterChip(), FilterChipProps, FocusTarget, ModalFocusRef, ModalPortalProps, PortalActions, PortalActionsContext (+50 more)

### Community 23 - "Prioridade média"
Cohesion: 0.11
Nodes (33): syncMyListOp(), DbMyListRow, deleteMyListTitle(), fetchMyList(), fetchMyListPage(), upsertMyListBatch(), upsertMyListTitle(), DbSeriesProgressRow (+25 more)

### Community 24 - "(tabs)/_layout.tsx"
Cohesion: 0.16
Nodes (15): createStyles(), TAB_ITEMS, TabBar(), TabBarProps, TabLayout(), BottomFadeScrim(), BottomFadeScrimProps, FALLBACK_TAB_BAR_REF (+7 more)

### Community 25 - "package.json"
Cohesion: 0.12
Nodes (16): allowScripts, unrs-resolver@1.12.2, expo-build-properties@~57.0.24, expo-crypto@57.0.4, expo-font@~57.0.4, expo-image-picker@~57.0.22, expo-status-bar@~57.0.1, main (+8 more)

### Community 26 - "authService.ts"
Cohesion: 0.09
Nodes (36): authAttemptTimestamps, AuthChangeEvent, changeUserPassword(), checkAuthRateLimit(), clearAuthSession(), clearLocalAuthSessionOnly(), formatSupabaseError(), loginWithCredentials() (+28 more)

### Community 27 - "fetch-tmdb-artwork.mts"
Cohesion: 0.10
Nodes (20): readWebOnlineStatus(), useNetworkStatus(), artwork, doubts, findBest(), isBearer, KEY, Match (+12 more)

### Community 28 - "ThemeContext.tsx"
Cohesion: 0.11
Nodes (27): createStyles(), OnboardingThemeScreen(), THEME_OPTION_CONFIGS, ThemeMiniPreviewColumn(), ThemeOptionConfig, ThemePreviewThumbnail(), AppButtonProps, BackButton() (+19 more)

### Community 29 - "secureStore.ts"
Cohesion: 0.22
Nodes (14): clearChunks(), clearLegacyStorage(), keyOperationQueue, readCount(), SecureStore, Slot, SupabaseSecureStorage, CHUNK_MAX_BYTES (+6 more)

### Community 30 - "useThemedStyles"
Cohesion: 0.11
Nodes (37): createStyles(), EditProfileScreen(), ProfileSnapshot, AvatarSnapshot, createStyles(), OnboardingAvatarScreen(), computeRevealProgress(), HeaderAvatar() (+29 more)

### Community 31 - "AuthContext.tsx"
Cohesion: 0.17
Nodes (25): AuthContext, AuthContextValue, AuthProvider(), mergeSessionUser(), readPersistedRecoveryLock(), writePersistedRecoveryLock(), RegistrationResult, clearPendingHomeTourUserId() (+17 more)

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
Cohesion: 0.11
Nodes (17): CANONICAL_PROVIDERS, constantTimeEqual(), resolveSecretKey(), authorizeRequest(), CatalogBatchRow, DateRange, mapResultToRow(), MediaEndpoint (+9 more)

### Community 37 - "supabase.ts"
Cohesion: 0.16
Nodes (14): Arquitetura do NextWatch, Dados, autenticação e sessões, Lembretes de renovação, Encerramento das migrações legadas, deleteLegacyAuthTokens(), getSupabaseClient(), legacyOperation, migrateLegacySession() (+6 more)

### Community 38 - "useTitleDetailsController.test.mts"
Cohesion: 0.12
Nodes (14): catalogHooks, details, detailsCalls, detailsGate, episodes, episodesCalls, episodesGate, removed (+6 more)

### Community 39 - "WatchedTitleCard.tsx"
Cohesion: 0.23
Nodes (12): root, DrawHistoryEntry, areDrawHistoryCardPropsEqual(), areDrawHistoryEntriesEqual(), areMediaTitleCardFieldsEqual(), areMediaTitleCardPropsEqual(), areRatingSummariesEqual(), areStringArraysEqual() (+4 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.09
Nodes (14): modules, root, session, root, root, root, storageMap, RpcCall (+6 more)

### Community 41 - "useExploreCatalog.ts"
Cohesion: 0.14
Nodes (19): getTitleAverageRating(), ActiveFilterChip, EXPLORE_SORT_OPTIONS, RatingFilter, SortOption, useExploreCatalog(), CatalogPageResult, comparePopularityTieBreakers() (+11 more)

### Community 42 - "renewalReminders.ts"
Cohesion: 0.15
Nodes (19): initialStatus, NativeRenewalRemindersProvider(), RemindersContext, RemindersContextValue, ReminderStatus, renewalAccountPrefix(), clearForeignReminders(), clearRemindersForSessionChange() (+11 more)

### Community 43 - "useHomeWelcomeTour.ts"
Cohesion: 0.20
Nodes (16): TourSectionLayout, useHomeWelcomeTour(), UseHomeWelcomeTourParams, ClampedSpotlightRect, clampSpotlightRect(), computeIdealScrollOffset(), getHomeTourStep(), getNextHomeTourStage() (+8 more)

### Community 44 - "cache.ts"
Cohesion: 0.29
Nodes (13): buildCanonicalCacheKey(), getCatalogPayload(), getFromL1(), inFlightRequests, isL2CircuitOpen(), l1Cache, L1CacheEntry, loadCatalogPayload() (+5 more)

### Community 45 - "catalogRepo.ts"
Cohesion: 0.15
Nodes (30): getAllGenres(), getDrawGenres(), useCatalog(), RouletteDeepLinkParams, useRouletteFlow(), attachAbortSignal(), CatalogPageQueryParams, CatalogSummary (+22 more)

### Community 46 - "catalog.ts"
Cohesion: 0.07
Nodes (32): DrawFlowModalProps, styles, DrawResultPhase(), DrawResultPhaseProps, EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES (+24 more)

### Community 47 - "catalogSearch.ts"
Cohesion: 0.21
Nodes (16): getTitleServices(), normalizeSearchText(), buildTitleSearchIndex(), computeNameMatchScore(), EMPTY_WORD_SET, filterAndRankTitlesBySearch(), getSearchRelevanceScore(), getSearchRelevanceScoreForPreparedQuery() (+8 more)

### Community 48 - "Subscription"
Cohesion: 0.22
Nodes (14): matchesReminder(), PendingReminder, PlannedReminder, planRenewalReminders(), reconcileRenewalReminders(), ReconciliationInput, ReminderScheduler, RENEWAL_REMINDER_PREFIX (+6 more)

### Community 49 - "quota.ts"
Cohesion: 0.31
Nodes (9): readPositiveIntEnv(), checkIngressQuota(), consumeLocalQuota(), consumeSharedQuota(), consumeUpstreamQuota(), LocalQuotaEntry, localRateLimits, logQuotaExceeded() (+1 more)

### Community 51 - "params.ts"
Cohesion: 0.22
Nodes (9): ALLOWED_APPEND_TOKENS, ALLOWED_ENDPOINT_REGEX, DETAIL_PARAMS, DISCOVER_PARAMS, getParamRules(), LANGUAGE_PARAMS, PAGE_PARAMS, parseParams() (+1 more)

### Community 52 - "passwordRecovery.test.mts"
Cohesion: 0.12
Nodes (7): localStorage, manual, normal, recovery, root, sessionStorage, stubs

### Community 55 - "react-native"
Cohesion: 0.17
Nodes (22): ConfettiParticle(), ConfettiSpec, createStyles(), GoldConfettiBurst(), ModalPortal(), useCenterEntranceStyle(), HomeWelcomeTourOverlay(), HomeWelcomeTourOverlayProps (+14 more)

### Community 56 - "DrawRoulettePhase.tsx"
Cohesion: 0.14
Nodes (23): getArtworkUri(), TitleArtwork, TitleArtworkProps, createStyles(), DrawHistoryCard, DrawHistoryCardProps, getActionMeta(), buildReelItems() (+15 more)

### Community 57 - "subscriptionForm.ts"
Cohesion: 0.26
Nodes (10): SUBSCRIPTION_PROVIDER_NAMES, ALLOWED_PROVIDER_NAMES, buildValidatedSubscription(), BuildValidatedSubscriptionInput, BuildValidatedSubscriptionResult, generateSubscriptionId(), MAX_SUBSCRIPTION_PRICE, parseMonthlyPriceInput() (+2 more)

### Community 58 - "app/_layout.tsx"
Cohesion: 0.15
Nodes (15): APP_FONTS, RootLayout(), RootLayoutShell(), styles, unstable_settings, getTabStops(), ModalPortalHost(), ModalPortalProvider() (+7 more)

### Community 59 - "sheetDragGesture.ts"
Cohesion: 0.25
Nodes (9): useModalSheetGesture(), baseInput, resolveSheetPanActivation(), resolveSheetPanEndAction(), SHEET_DRAG_ACTIVATION_PX, SheetPanActivationDecision, SheetPanActivationInput, SheetPanEndAction (+1 more)

### Community 61 - "tmdb.test.mts"
Cohesion: 0.25
Nodes (4): ProxyCall, root, signTestJwt(), toBase64Url()

### Community 62 - "subscription.ts"
Cohesion: 0.36
Nodes (5): PROVIDER_DEEP_LINKS, SUBSCRIPTION_PROVIDERS, ProviderDeepLinkConfig, SubscriptionProvider, SubscriptionProviderName

### Community 64 - "progressIndexStore.test.mts"
Cohesion: 0.20
Nodes (5): IndexedStorageAdapter, root, SeriesProgressMap, FALLBACK_ICON_GLYPHS, getFallbackIconGlyph()

### Community 67 - "android"
Cohesion: 0.50
Nodes (4): buildFromSource, android, expo, autolinking

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 548 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `useTheme`, `useAuth`, `useProfile.ts`, `useThemedStyles`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `useRouletteFlow.test.mts`, `useAuth`, `progress/useSeriesProgress.ts`, `tmdb/index.ts`, `titleRating.ts`, `react-native`, `useTitleDetailsController.ts`, `react-native`, `(tabs)/_layout.tsx`, `package.json`, `fetch-tmdb-artwork.mts`, `ThemeContext.tsx`, `useThemedStyles`, `AuthContext.tsx`, `useTitleDetailsController.test.mts`, `useExploreCatalog.ts`, `renewalReminders.ts`, `useHomeWelcomeTour.ts`, `catalogRepo.ts`, `catalog.ts`, `passwordRecovery.test.mts`, `react-native`, `DrawRoulettePhase.tsx`, `app/_layout.tsx`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `useTheme` be split into smaller, more focused modules?**
  _Cohesion score 0.10087719298245613 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `react-native` to `useTheme`, `useAuth`, `useProfile.ts`, `useThemedStyles`, `dependencies`, `useMyList.ts`, `app/_layout.tsx`, `tmdb/index.ts`, `react-native`, `useTitleDetailsController.ts`, `react-native`, `react`, `(tabs)/_layout.tsx`, `package.json`, `fetch-tmdb-artwork.mts`, `ThemeContext.tsx`, `secureStore.ts`, `useThemedStyles`, `AuthContext.tsx`, `supabase.ts`, `useExploreCatalog.ts`, `renewalReminders.ts`, `useHomeWelcomeTour.ts`, `catalog.ts`, `DrawRoulettePhase.tsx`, `app/_layout.tsx`, `subscription.ts`?**
  _High betweenness centrality (0.097) - this node is a cross-community bridge._
- **Should `useProfile.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05643896976483763 - nodes in this community are weakly interconnected._
- **Why does `MediaTitle` connect `tmdb/index.ts` to `useTheme`, `useThemedStyles`, `useDrawHistory.ts`, `useMyList.ts`, `useRouletteFlow.test.mts`, `useAuth`, `react-native`, `useTitleDetailsController.ts`, `react`, `Prioridade média`, `fetch-tmdb-artwork.mts`, `useTitleDetailsController.test.mts`, `WatchedTitleCard.tsx`, `useExploreCatalog.ts`, `catalogRepo.ts`, `catalog.ts`, `catalogSearch.ts`, `DrawRoulettePhase.tsx`, `tmdb.test.mts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `useThemedStyles` be split into smaller, more focused modules?**
  _Cohesion score 0.08090117767537122 - nodes in this community are weakly interconnected._