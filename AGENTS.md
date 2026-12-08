# AGENTS.md — NextWatch

Guia de arquitetura, convenções, mapa de dependências e protocolo de QA para agentes de engenharia atuando neste repositório.

---

## 1. Visão Geral & Stack
O **NextWatch** é um aplicativo multiplataforma (Android, iOS e Web) para descoberta de filmes, séries e animes, sorteio inteligente ("Roleta") baseado nas assinaturas ativas e controle de custos/lembretes de renovação.

- **Core:** Expo SDK 57 (`expo@~57.0.33`), React Native `0.86.3`, React `19.2.3`, Expo Router (`typedRoutes` e `reactCompiler` ativos em `app.json`).
- **Estado & Persistência:** TanStack React Query v5 (`services/queryClient.ts`), Context API (`AuthContext`, `ThemeContext`, `RenewalRemindersContext`), armazenamento versionado com filas sequenciais (`utils/offlineStoreCore.ts`, `services/offlineStore.ts`) e armazenamento seguro em chunks (`services/secureStore.ts`, `utils/secureStoreChunking.ts`).
- **Módulo Nativo Android:** `modules/renewal-reminders/android/.../RenewalRemindersModule.kt` (`AlarmManager` + `BroadcastReceiver` para reagendar lembretes de renovação após boot/mudança de horário).
- **Backend & Edge Functions (Deno / Supabase):**
  - `supabase/functions/tmdb-proxy/` (`index.ts`, `auth.ts`, `cache.ts`, `params.ts`, `quota.ts`, `contentRating.ts`).
  - `supabase/functions/sync-catalog/index.ts`.
  - `supabase/functions/sync-streaming-plans/index.ts`.
  - `supabase/functions/_shared/` (`catalogMetadata.ts`, `contentRating.ts`, `env.ts`, `http.ts`).

---

## 2. Mapa Real do Código (Baseado no Grafo AST)

Antes de fazer buscas amplas no repositório, consulte este mapa de responsabilidades para ir direto aos arquivos certos:

### Rotas & Telas (`app/`)
- `app/_layout.tsx` — Providers globais (`ThemeProvider`, `AuthProvider`, `RenewalRemindersProvider`, `ModalPortalProvider`) e `RecoveryLinkGuard`.
- `app/(auth)/login.tsx`, `register.tsx`, `reset-password.tsx` — Autenticação, validação de idade/senha e fluxo de recuperação.
- `app/onboarding/_layout.tsx`, `index.tsx` — Fluxo pós-cadastro (`signupOnboarding.ts`).
- `app/(tabs)/_layout.tsx`, `index.tsx` (Home & Roleta), `explore.tsx` (Explorar), `my-list.tsx` (Salvos & Progresso), `subscriptions.tsx` (Assinaturas), `profile.tsx` (Perfil & Classificação Indicativa).
- `app/title/[id].tsx` — Detalhes completos do título, temporadas/episódios, elenco, similares e avaliação.
- `app/draw-history.tsx` — Histórico de sorteios e ações tomadas.
- `app/edit-profile.tsx` — Edição de nome, senha e avatar (presets ou upload com validação binária).

### Controladores & Hooks de Domínio (`hooks/`)
- **Roleta:** `hooks/useRouletteFlow.ts`, `hooks/usePersistedDrawFilters.ts`, `utils/roulette.ts`.
- **Catálogo & Busca:** `hooks/catalog/useCatalog.ts`, `useCatalogSearch.ts`, `useCatalogTitles.ts`, `useTitleDetails.ts`, `useTitleDurations.ts`, `useVisibleCatalogTitles.ts`, `hooks/useExploreCatalog.ts`, `hooks/useDailyTitles.ts`.
- **Detalhes & Progresso:** `hooks/useTitleDetailsController.ts`, `hooks/progress/useSeriesProgress.ts`, `useWatchedProgressSummary.ts`, `useLegacyRouletteReconcile.ts`, `watchedProgressCache.ts`, `progressStorage.ts`.
- **Avaliações:** `hooks/usePersonalRating.ts`, `hooks/useTitleRatingSummary.ts`, `services/personalRatingCache.ts`, `utils/ratingSummaryWindow.ts`.
- **Conta & Assinaturas:** `hooks/useProfile.ts`, `hooks/useProfileSummary.ts`, `hooks/useSubscriptions.ts`, `hooks/useStreamingPlans.ts`, `hooks/useMyList.ts`, `hooks/useDrawHistory.ts`, `hooks/useContentRating.ts`, `hooks/usePasswordRecovery.ts`.

### Serviços, Repositórios & Utilitários (`services/` & `utils/`)
- **Repositórios Supabase:** `services/repositories/` (`catalogRepo.ts`, `subscriptionsRepo.ts`, `myListRepo.ts`, `drawHistoryRepo.ts`, `progressRepo.ts`, `ratingRepo.ts`, `profileRepo.ts`).
- **Infraestrutura Offline & Sessão:** `utils/offlineStoreCore.ts` (`createOperationSequencer`, `createPendingOpsMapStore`, `createPendingListStore`, `createVersionedStorage`), `utils/progressIndexStore.ts`, `services/sessionLifecycle.ts`, `services/subscriptionsLocalCache.ts`.
- **Auth & Segurança:** `services/authService.ts`, `services/recoveryService.ts`, `utils/recoveryUrl.ts`, `services/secureStore.ts`, `utils/avatarBinaryParser.ts`, `utils/avatarValidation.ts`, `services/avatarStorageService.ts`, `services/avatarSignedUrlCache.ts`.
- **TMDB & Deep Links de Streaming:** `services/tmdb/` (`client.ts`, `catalogFetch.ts`, `search.ts`, `titleDetails.ts`, `titleLookup.ts`, `titleMetadata.ts`, `seasonEpisodes.ts`, `providers.ts`, `mappers.ts`), `services/streamingLinks.ts` (JustWatch, Kitsu, AniList, Globoplay, Crunchyroll), `utils/linking.ts`.
- **Lembretes:** `services/renewalReminders.ts`, `services/renewalReminderReconciliation.ts`, `utils/renewalDates.ts`.

### UI & Design System (`components/`)
- `components/atoms/` — `AppText`, `AppIcon` (com fallback em `utils/iconFallback.ts`), `AppButton`, `AppInput`, `PasswordInput`, `TitleArtwork`, `ServiceLogo`, `ContentRatingBadge`, `ModalPortal`, `BirthDatePicker` (`.tsx` + `.web.tsx`), `CollapsibleSection`, `ExpandableText`.
- `components/organisms/` — `AnimatedModalShell/` (`useModalSheetGesture.ts`, `SheetScrollContext.tsx`), `DrawModal/` (`DrawFlowModal`, `DrawFiltersPhase`, `DrawRoulettePhase`, `DrawResultPhase`), `TitleDetailCard.tsx` + `TitleDetails/*`, `SubscriptionEditorModal.tsx`, `ExploreFiltersModal.tsx`, `PersonalRatingModal.tsx`, `RatingInfoSheet.tsx`, `ConfirmDialog.tsx`.

---

## 3. Invariantes Críticas de Negócio (Regras de Ouro)
1. **Isolamento de Sessão (`sessionLifecycle.ts`):** Ao trocar de usuário ou fazer logout (`runSessionSignOutHandlers` / `runSessionUserChangeHandlers`), todos os caches em memória e storage local (React Query, avatares assinados, notas pessoais, assinaturas, onboarding pendente, lembretes estrangeiros) devem ser invalidados sem vazar dados entre contas.
2. **Classificação Indicativa (`useContentRating` + `useVisibleCatalogTitles` + `tmdb-proxy/contentRating.ts`):** Títulos acima da faixa etária permitida pelo usuário nunca devem aparecer em resultados de busca, cache (`findCachedRelatedTitle`), snapshots salvos (`myListRepo`) ou histórico.
3. **Integridade Offline & Concorrência (`offlineStoreCore.ts`):** Toda mutação otimista (listas, progresso de episódios, histórico de sorteios, assinaturas) usa `OperationSequencer` e filas persistidas (`pendingOpsMap` / `pendingList`). Nunca sobrescreva alterações locais pendentes durante um refetch do Supabase.
4. **Abort & Corridas Assíncronas:** Fluxos de sorteio (`useRouletteFlow`), busca (`useExploreCatalog` / `useCatalogSearch`) e detalhes (`useTitleDetailsController`) devem respeitar `AbortSignal` para impedir que respostas atrasadas sobrescrevam o estado atual.
5. **Segurança nas Edge Functions & Uploads:**
   - `tmdb-proxy` exige JWT válido (`auth.ts`), valida endpoints/parâmetros permitidos (`params.ts`) e aplica cotas de ingresso/upstream (`quota.ts`).
   - Uploads de avatar validam magic bytes, dimensões e ownership do caminho (`avatarBinaryParser.ts`, `avatarValidation.ts`).
6. **Idioma:** Todo texto de UI, relatórios de QA, diagnósticos e comentários devem estar em **Português (Brasil)**.

---

## 4. Fluxo de Verificação Estática & Testes
Sempre execute estas checagens antes de finalizar qualquer análise ou correção:
1. **Typecheck:** `npx tsc --noEmit`
2. **Lint:** `npm run lint`
3. **Suíte de Testes Unitários (`__tests__/*.test.mts`):** `npm test`
   - Nota: Os testes usam `node:test` + `node:assert` e o harness em `__tests__/helpers/hookHarness.mts`. Ao encontrar um bug lógico, escreva ou sugira um teste `.test.mts` reproduzindo a falha antes de corrigir.
4. **Grafo de Arquitetura (opcional):** Se `graphify-out/` existir e você alterar imports/arquivos, atualize com `graphify update .`.
5. **Modo Auditoria/QA:** Quando solicitado apenas para identificar bugs, **não modifique arquivos do repositório** — apenas reporte com arquivo, linha, prova e proposta de correção.

---

## 5. Validação Dinâmica no Waydroid (Condicional)
O app **pode ou não** estar aberto no emulador Android **Waydroid** durante a execução. **Nunca assuma que o emulador está rodando sem verificar antes.**

### Passo 1: Checagem de disponibilidade
Execute:
```bash
adb devices
```
- **Se não houver dispositivo com status `device`:** pule os testes dinâmicos, execute a auditoria via análise estática + suíte `npm test` e registre explicitamente no relatório que a validação visual no Waydroid foi ignorada porque nenhum dispositivo ADB estava ativo.
- **Se houver dispositivo `device` ativo:** verifique se o app está aberto e em foco:
  ```bash
  adb shell dumpsys window | grep -E 'mCurrentFocus'
  ```

### Passo 2: Ferramentas de Inspeção e Teste E2E (Somente quando ativo)
- **Localizar elementos na tela pelo `accessibilityLabel` (`content-desc`) ou texto (sem adivinhar coordenadas):**
  ```bash
  adb shell uiautomator dump /sdcard/view.xml && adb pull /sdcard/view.xml /tmp/view.xml
  ```
  Extraia o centro dos `bounds="[x1,y1][x2,y2]"` no XML para clicar com precisão.
- **Simular ações do usuário:**
  - Toque: `adb shell input tap <X> <Y>`
  - Scroll: `adb shell input swipe <X1> <Y1> <X2> <Y2> 300`
  - Digitação: `adb shell input text "<texto>"`
  - Botão Voltar (testar `AnimatedModalShell` e navegação): `adb shell input keyevent 4`
- **Testar Deep Links (roleta, detalhes, recovery URL):**
  ```bash
