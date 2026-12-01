# Graph Report - NextWatch  (2026-11-23)

## Corpus Check
- 157 files · ~85,881 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 9, .example 1, .zip 1)

## Summary
- 1069 nodes · 3913 edges · 39 communities (31 shown, 8 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 90 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b7bf0402`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- index.tsx
- edit-profile.tsx
- profileRepo.ts
- useThemedStyles
- expo
- useSubscriptions.ts
- dependencies
- useDrawHistory.ts
- package.json
- index.ts
- useMyList.ts
- app/_layout.tsx
- catalog.ts
- hasSupabaseConfig
- subscriptions.tsx
- details.ts
- expo-haptics
- react-native
- NextWatch
- useTitleDetailsController.ts
- AppText.tsx
- offlineStore.ts
- DrawFiltersPhase.tsx
- withAlpha
- useCatalog.ts
- package.json
- expo-blur
- fetch-tmdb-artwork.mts
- ThemeContext.tsx
- secureStore.ts
- expo-constants@~57.0.22
- expo-font
- scripts
- tsconfig.json
- metro.config.js
- @expo-google-fonts/fraunces
- expo-status-bar@~57.0.1
- react-native-web@~0.21.0
- @supabase/supabase-js

## God Nodes (most connected - your core abstractions)
1. `useThemedStyles()` - 109 edges
2. `useTheme()` - 97 edges
3. `AppText()` - 96 edges
4. `react-native` - 82 edges
5. `react` - 63 edges
6. `Theme` - 55 edges
7. `useAuth()` - 40 edges
8. `@expo/vector-icons` - 37 edges
9. `MediaTitle` - 32 edges
10. `AppIcon()` - 31 edges

## Surprising Connections (you probably didn't know these)
- `parseHistoryData()` --indirect_call--> `isDrawHistoryEntry()`  [INFERRED]
  hooks/useDrawHistory.ts → types/drawHistory.ts
- `parseStoredTitlesData()` --indirect_call--> `isMediaTitle()`  [INFERRED]
  hooks/useMyList.ts → constants/catalog.ts
- `ResetPasswordScreen()` --calls--> `AppText()`  [EXTRACTED]
  app/(auth)/reset-password.tsx → components/atoms/AppText.tsx
- `ResetPasswordScreen()` --calls--> `useTheme()`  [EXTRACTED]
  app/(auth)/reset-password.tsx → contexts/ThemeContext.tsx
- `ResetPasswordScreen()` --calls--> `useThemedStyles()`  [EXTRACTED]
  app/(auth)/reset-password.tsx → contexts/ThemeContext.tsx

## Import Cycles
- None detected.

## Communities (39 total, 8 thin omitted)

### Community 0 - "index.tsx"
Cohesion: 0.19
Nodes (18): createStyles(), HomeScreen(), ConfettiParticle(), ConfettiSpec, createStyles(), GoldConfettiBurst(), createStyles(), ServiceLogo() (+10 more)

### Community 1 - "edit-profile.tsx"
Cohesion: 0.05
Nodes (85): createStyles(), LoginScreen(), SHOWCASE_SERVICES, createStyles(), RegisterScreen(), createStyles(), ResetPasswordScreen(), createStyles() (+77 more)

### Community 2 - "profileRepo.ts"
Cohesion: 0.07
Nodes (58): computeRevealProgress(), HeaderAvatar(), HeaderAvatarProps, styles, createStyles(), HEADER_AVATAR_BORDER_WIDTH, HEADER_AVATAR_SIZE, UserAvatar() (+50 more)

### Community 3 - "useThemedStyles"
Cohesion: 0.16
Nodes (34): createStyles(), TitleDetailsScreen(), AppText(), BackButton(), BookmarkIcon(), createStyles(), ExpandableBody(), ExpandableText() (+26 more)

### Community 4 - "expo"
Cohesion: 0.06
Nodes (30): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, allowBackup, package, predictiveBackGestureEnabled (+22 more)

### Community 5 - "useSubscriptions.ts"
Cohesion: 0.13
Nodes (28): PROVIDER_DEEP_LINKS, SUBSCRIPTION_PROVIDERS, EMPTY_SUBSCRIPTIONS, useSubscriptions(), @react-native-async-storage/async-storage, DbSubscriptionRow, deleteSubscription(), fetchSubscriptions() (+20 more)

### Community 6 - "dependencies"
Cohesion: 0.11
Nodes (18): dependencies, expo-build-properties@~57.0.23, expo-image@~57.0.5, expo-image-picker@~57.0.21, expo-linear-gradient@~57.0.2, expo-router@~57.0.31, expo-splash-screen@~57.0.11, @expo/vector-icons@^15.0.3 (+10 more)

### Community 7 - "useDrawHistory.ts"
Cohesion: 0.17
Nodes (24): sanitizeHexColor(), sanitizeTmdbPath(), VALID_MEDIA_KINDS, drawHistoryPendingStore, drawHistoryStorage, EMPTY_HISTORY, generateLocalEntryId(), isPendingInsert() (+16 more)

### Community 8 - "package.json"
Cohesion: 0.15
Nodes (13): { defineConfig }, expoConfig, devDependencies, eslint@^9.25.0, eslint-config-expo@~57.0.2, @expo/ngrok@^4.1.3, @types/react@~19.2.4, typescript@~6.0.3 (+5 more)

### Community 9 - "index.ts"
Cohesion: 0.09
Nodes (17): ALLOWED_APPEND_TOKENS, ALLOWED_PARAMS, CONFIGURED_PUBLIC_KEYS, constantTimeEqual(), corsHeaders, isL2CircuitOpen(), l1Cache, L1CacheEntry (+9 more)

### Community 10 - "useMyList.ts"
Cohesion: 0.15
Nodes (20): isMediaTitle(), applyPendingOps(), EMPTY_TITLES, myListPendingStore, myListStorage, parsePendingOp(), parseStoredTitlesData(), PendingOp (+12 more)

### Community 11 - "app/_layout.tsx"
Cohesion: 0.07
Nodes (46): RecoveryLinkGuard(), RootLayout(), RootLayoutShell(), styles, unstable_settings, ModalPortal(), ModalPortalHost(), ModalPortalProps (+38 more)

### Community 12 - "catalog.ts"
Cohesion: 0.07
Nodes (53): DrawFlowModalProps, styles, DrawResultPhase(), DrawResultPhaseProps, EXCLUDED_DRAW_GENRES, floorToOneDecimal(), GENRE_ICONS, GENRES (+45 more)

### Community 13 - "hasSupabaseConfig"
Cohesion: 0.11
Nodes (30): EMPTY_BY_TITLE, EMPTY_IDS, EMPTY_MAP, ProgressMutationInput, ProgressMutationOutcome, readLocalWatchedProgress(), seriesProgressStorage, syncSeriesProgressEntry() (+22 more)

### Community 14 - "subscriptions.tsx"
Cohesion: 0.15
Nodes (22): createStyles(), SubscriptionsScreen(), AnimatedModalShell(), AnimatedModalShellProps, createStyles(), ModalShellVariant, AppIcon(), createStyles() (+14 more)

### Community 15 - "details.ts"
Cohesion: 0.06
Nodes (102): getArtworkUri(), TitleArtworkProps, CATALOG, TMDB_ARTWORK, TmdbArtwork, queryClient, queryKeys, getSupabaseAnonKey() (+94 more)

### Community 17 - "react-native"
Cohesion: 0.12
Nodes (37): createStyles(), DrawHistoryScreen(), HistoryFilter, ListsTab, MyListScreen(), createStyles(), ExploreScreen(), createStyles() (+29 more)

### Community 18 - "NextWatch"
Cohesion: 0.10
Nodes (19): 1. Clonar o repositório e instalar dependências, 2. Configurar variáveis de ambiente, 3. Iniciar o servidor de desenvolvimento, Atribuição e Licença, Autenticação e Perfil, Build Android (EAS), Catálogo e Busca, Configuração e Instalação (+11 more)

### Community 19 - "useTitleDetailsController.ts"
Cohesion: 0.13
Nodes (28): createStyles(), WatchedTitleCard, WatchedTitleCardProps, getMetacriticScore(), isSerialTitle(), useCatalog(), useSeasonEpisodes(), useTitleById() (+20 more)

### Community 20 - "AppText.tsx"
Cohesion: 0.27
Nodes (9): AppTextProps, createStyles(), resolveFontFamily(), textStyle, FONT_FAMILIES, TABULAR_NUMS_STYLE, TextFamily, TextRole (+1 more)

### Community 21 - "offlineStore.ts"
Cohesion: 0.09
Nodes (37): asyncStorageAdapter, createPendingListStore(), createPendingOpsMapStore(), createVersionedStorage(), readStorageFlag(), Item, Op, createOperationSequencer() (+29 more)

### Community 22 - "DrawFiltersPhase.tsx"
Cohesion: 0.11
Nodes (31): createStyles(), FilterChip(), FilterChipProps, createStyles(), StreamingChip(), StreamingChipProps, AnimatedRollingNumber(), AnimatedRollingNumberProps (+23 more)

### Community 23 - "withAlpha"
Cohesion: 0.12
Nodes (24): createStyles(), CollapsibleSection(), CollapsibleSectionProps, styles, ExpandableBodyProps, ExpandableTextProps, SkeletonBox(), SkeletonBoxProps (+16 more)

### Community 24 - "useCatalog.ts"
Cohesion: 0.08
Nodes (7): CatalogStatus, EMPTY_EPISODES, EMPTY_TITLES, useTitlesByIds(), useTitlesDurations(), @tanstack/react-query@^5.108.2, @tanstack/react-query

### Community 25 - "package.json"
Cohesion: 0.13
Nodes (14): allowScripts, unrs-resolver@1.12.2, @expo-google-fonts/plus-jakarta-sans@^0.4.2, expo-secure-store@~57.0.4, react-dom@19.2.3, react-native-screens@~4.26.0, main, name (+6 more)

### Community 27 - "fetch-tmdb-artwork.mts"
Cohesion: 0.21
Nodes (10): artwork, doubts, findBest(), isBearer, KEY, Match, normalize(), score() (+2 more)

### Community 28 - "ThemeContext.tsx"
Cohesion: 0.13
Nodes (18): createStyles(), FloatingTabBar(), FloatingTabBarProps, TabLayout(), BottomFadeScrim(), BottomFadeScrimProps, darkColors, darkTheme (+10 more)

### Community 29 - "secureStore.ts"
Cohesion: 0.24
Nodes (9): deleteTrailingOrphanChunks(), keyOperationQueue, CHUNK_MAX_BYTES, itemChunkKey(), metaChunkKey(), parseChunkCount(), sanitizeStorageKey(), splitUtf8Chunks() (+1 more)

### Community 32 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, artwork, ios, lint, start, start:tunnel, test (+1 more)

### Community 33 - "tsconfig.json"
Cohesion: 0.22
Nodes (8): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, paths, strict, exclude, extends, include

### Community 34 - "metro.config.js"
Cohesion: 0.33
Nodes (4): config, { getDefaultConfig }, expo@~57.0.33, expo

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 292 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `react-native` to `index.tsx`, `edit-profile.tsx`, `profileRepo.ts`, `useThemedStyles`, `useSubscriptions.ts`, `dependencies`, `app/_layout.tsx`, `catalog.ts`, `hasSupabaseConfig`, `subscriptions.tsx`, `details.ts`, `useTitleDetailsController.ts`, `AppText.tsx`, `DrawFiltersPhase.tsx`, `withAlpha`, `package.json`, `ThemeContext.tsx`, `secureStore.ts`?**
  _High betweenness centrality (0.103) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `edit-profile.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.054705003734129946 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react-native` to `index.tsx`, `edit-profile.tsx`, `profileRepo.ts`, `useThemedStyles`, `useSubscriptions.ts`, `dependencies`, `useDrawHistory.ts`, `useMyList.ts`, `app/_layout.tsx`, `catalog.ts`, `hasSupabaseConfig`, `subscriptions.tsx`, `details.ts`, `useTitleDetailsController.ts`, `DrawFiltersPhase.tsx`, `withAlpha`, `useCatalog.ts`, `package.json`, `ThemeContext.tsx`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `profileRepo.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07365967365967366 - nodes in this community are weakly interconnected._
- **Why does `@react-native-async-storage/async-storage` connect `useSubscriptions.ts` to `edit-profile.tsx`, `profileRepo.ts`, `dependencies`, `app/_layout.tsx`, `catalog.ts`, `hasSupabaseConfig`, `offlineStore.ts`, `package.json`, `ThemeContext.tsx`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `expo` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._