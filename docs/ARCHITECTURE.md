# Arquitetura do NextWatch

O Expo Router monta os providers globais em `app/_layout.tsx`. Telas e modais compõem hooks de domínio. O `useRouletteFlow` coordena filtros, candidatos, o giro e as ações do resultado. O `useTitleDetailsController` coordena a rota `app/title/[id].tsx`, incluindo resolução do título, detalhes ricos, episódios, progresso e avaliações. Na tela inicial, o `TitleDetailsModal` recebe título, estado e callbacks do chamador.

```mermaid
flowchart LR
  subgraph Client["App Expo / React Native"]
    Routes["Rotas, telas e modais"]
    Controllers["useRouletteFlow e useTitleDetailsController"]
    Hooks["Hooks de domínio"]
    Query["@tanstack/react-query · QueryClient / queryKeys"]
    Auth["AuthContext"]
    AuthService["authService"]
    Recovery["recoveryService"]
    Lifecycle["sessionLifecycle"]
    Offline["offlineStore"]
    Async["AsyncStorage"]
    Secure["secureStore"]
    Credentials["Keychain / Keystore ou sessionStorage na Web"]
    SDK["Cliente Supabase"]
    TmdbClient["services/tmdb"]
    Reminders["RenewalRemindersProvider / renewalReminders"]
    Android["RenewalRemindersModule.kt"]
    ExpoNotifications["Expo Notifications"]
    Device["Notificações locais do aparelho"]

    subgraph Repos["Repositórios em services/repositories"]
      Catalog["catalogRepo"]
      List["myListRepo"]
      History["drawHistoryRepo"]
      Progress["progressRepo"]
      Profile["profileRepo"]
      Rating["ratingRepo"]
      Subs["subscriptionsRepo"]
    end
  end

  subgraph Backend["Supabase"]
    DB["PostgreSQL · tabelas, RLS e RPCs"]
    AuthBackend["Supabase Auth"]
    Avatars["Supabase Storage · avatares"]
    Proxy["tmdb-proxy"]
    Sync["sync-catalog"]
    Cron["pg_cron / pg_net"]
    Shared["_shared/ · HTTP, env e metadados"]
  end

  TMDB["API TMDB"]

  Routes --> Controllers --> Hooks
  Routes --> Hooks
  Controllers -->|"contagem e sorteio"| Catalog
  Controllers --> Query
  Hooks --> Query
  Hooks --> Catalog & List & History & Progress & Profile & Rating & Subs
  Catalog & List & History & Progress & Profile & Rating & Subs --> SDK
  SDK --> DB
  Hooks -->|"serviços de avatar"| SDK
  SDK --> Avatars

  Routes --> Auth
  Hooks --> Auth
  Auth --> AuthService --> SDK --> AuthBackend
  Auth --> Recovery
  Routes -->|"guarda de links de recuperação"| Recovery
  Recovery -->|"cliente isolado"| AuthBackend
  Auth & AuthService --> Lifecycle
  Lifecycle -->|"limpa cache entre sessões"| Query
  Lifecycle -->|"reconcilia lembretes da conta"| Reminders
  SDK --> Secure --> Credentials

  Hooks -->|"cache e filas persistidas"| Offline --> Async
  Hooks -->|"busca e detalhes sob demanda"| TmdbClient --> Proxy --> TMDB
  Proxy -->|"cache compartilhado e cotas"| DB
  Cron -->|"sync incremental diário e completo semanal"| Sync
  Sync -->|"escreve catalog_titles"| DB
  Sync --> TMDB
  Proxy & Sync -.->|"importam utilitários"| Shared

  Reminders -->|"lê assinaturas"| Hooks
  Reminders -->|"agenda no Android"| Android
  Reminders -->|"agenda no iOS e gerencia notificações no Android/iOS"| ExpoNotifications
  Android --> Device
  ExpoNotifications --> Device
```

## Dados, autenticação e sessões

- A instância de `QueryClient` organiza o cache em memória e os ciclos de consulta e mutação. No app nativo, `services/queryClient.ts` liga atividade e conectividade do aparelho a `focusManager` e `onlineManager`. As coleções que usam `offlineStore` persistem cache e pendências por usuário em AsyncStorage. Minha Lista consulta novamente na reconexão, envia as operações pendentes e então reconcilia os dados remotos.
- Os repositórios concentram o acesso às tabelas e RPCs. `catalogRepo` lê o catálogo sincronizado e executa as RPCs de contagem e sorteio. Busca global, duração, detalhes e episódios usam `services/tmdb`. Toda chamada do app à **API** do TMDB passa por `tmdb-proxy`. As URLs de imagens do CDN TMDB são usadas para exibir as artes. `sync-catalog` consulta a API no servidor e atualiza `catalog_titles`. O script de manutenção `npm run artwork` roda fora do app.
- `AuthContext` restaura a sessão via `authService` e aguarda os handlers de troca de usuário antes de publicar a próxima conta. No logout explícito, `authService` confirma a limpeza da sessão local e executa os handlers de saída. No evento `SIGNED_OUT` observado, o provider reseta a sessão e dispara os handlers registrados. Entre as assinaturas do ciclo de vida estão o cache do React Query, os caches de avaliação e de URLs assinadas e os lembretes.
- `secureStore` armazena a sessão do SDK no Keychain/Keystore nativo e em `sessionStorage` na Web. O módulo `recoveryService` usa um cliente de autenticação separado para processar e concluir a recuperação. Na Web, o lock de recuperação do provider também persiste na sessão da aba.

## Lembretes de renovação

`RenewalRemindersProvider` lê as assinaturas e pede uma reconciliação local na abertura, na volta ao primeiro plano e quando os dados mudam. O calendário do aparelho determina as ocorrências. No Android, `RenewalRemindersModule.kt` agenda e rearma os lembretes no sistema, e Expo Notifications gerencia permissões, canais e notificações. No iOS, Expo Notifications agenda com gatilhos de calendário. A Web permite editar a preferência de lembrete, e a entrega acontece nos apps instalados.

O plano de retirada das rotinas de compatibilidade está em [LEGACY_DEPRECATION.md](LEGACY_DEPRECATION.md).
