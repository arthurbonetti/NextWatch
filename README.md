<div align="center">
  <img src="./assets/images/icon.png" alt="NextWatch Logo" width="112" />

  # NextWatch

  **Curadoria inteligente de streaming e gestão financeira de assinaturas.**

  [![React Native](https://img.shields.io/badge/React%20Native-0.86.3-61DAFB?logo=react&logoColor=black)](https://reactnative.dev)
  [![Expo](https://img.shields.io/badge/Expo-~57.0.33-000020?logo=expo&logoColor=white)](https://expo.dev)
  [![TypeScript](https://img.shields.io/badge/TypeScript-~6.0.3-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
  [![TMDB API](https://img.shields.io/badge/TMDB-API%20v3%2Fv4-01B4E4?logo=themoviedatabase&logoColor=white)](https://www.themoviedb.org)
  [![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Sync-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
</div>

---

## Sumário

- [Visão Geral](#visão-geral)
- [Funcionalidades](#funcionalidades)
- [Stack Tecnológica](#stack-tecnológica)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Configuração e Instalação](#configuração-e-instalação)
- [Scripts Disponíveis](#scripts-disponíveis)
- [Build Android (EAS)](#build-android-eas)
- [Atribuição e Licença](#atribuição-e-licença)

---

## Visão Geral

O **NextWatch** é uma aplicação multiplataforma (Android, iOS e Web) desenvolvida em React Native com Expo para centralizar a descoberta de conteúdo sob demanda e o controle de gastos com plataformas de streaming.

O aplicativo resolve dois problemas recorrentes no consumo de mídia digital:
- **Fadiga de escolha**: recomenda filmes, séries e animes exclusivamente dentre os serviços que o usuário realmente assina e mantém ativos.
- **Visibilidade financeira**: consolida mensalidades, projeta custos anuais em BRL e organiza datas de vencimento das assinaturas.

A arquitetura opera com sincronização autenticada via Supabase: o catálogo de filmes, séries e animes é mantido de forma centralizada no PostgreSQL (`catalog_titles`) por uma rotina semanal em segundo plano (`sync-catalog` + `pg_cron`), enquanto dados do usuário contam com persistência local em `AsyncStorage` e fila de operações pendentes para funcionamento offline.

---

## Funcionalidades

### Roleta de Sorteio
- Seleção aleatória via RPC no PostgreSQL (`draw_roulette_titles` / `count_roulette_candidates`) sobre **100% do catálogo sincronizado** para os provedores ativos do usuário, com nota média mínima de `6.0` e mínimo de `25` votos no TMDB.
- Filtros por categoria (`Todos`, `Filme`, `Série`, `Anime`), gênero e ocultação de títulos já assistidos.
- Trava anti-repetição contra sorteios duplicados em sequência e modo de demonstração local quando sem backend configurado.
- Registro imediato da decisão tomada pelo usuário (`assistiu`, `salvou`, `sorteou outro`, `ignorou`).

### Catálogo e Busca
- Sincronização centralizada do **The Movie Database (TMDB)** para o PostgreSQL do Supabase via Edge Function `sync-catalog`: rotina incremental diária (`mode: 'recent'`) para novos lançamentos e varredura completa semanal (`mode: 'full'` via `pg_cron` + `pg_net`) com *upsert* por ID, remoção de provedores expirados e particionamento automático por intervalo de datas caso algum catálogo ultrapasse o teto de 500 páginas do `/discover`, além da Edge Function `tmdb-proxy` para detalhes sob demanda, duração, temporadas/episódios e busca global.
- Aba **Explorar** com paginação infinita no banco (`query_catalog_titles`, 30 títulos por página) e mesclagem com busca remota (`searchCatalogTitles`) para encontrar obras fora das assinaturas ativas.
- Resumo leve (`get_catalog_summary`) para Início e Perfil, evitando carregar milhares de registros na memória do aplicativo.
- Filtros combináveis por avaliação, tipo de mídia, gênero, plataforma de streaming e ordenação (`Mais populares`, `Maior nota`, `Mais recentes`, `A–Z`).
- Tela e modal de detalhes com resolução sob demanda de duração (filmes) ou quantidade de temporadas e episódios (séries e animes), sinopse expansível e artes em alta resolução.

### Gestão de Assinaturas
- Painel financeiro com total mensal ativo e projeção de custo anual em Reais (`BRL`).
- Cadastro, edição, ativação/pausa e remoção de provedores (Netflix, Disney+, Max, Prime Video, Globoplay, Apple TV+, Crunchyroll, entre outros).
- Lembretes locais de renovação para assinaturas ativas, às 9h no horário do aparelho, com 1, 3 ou 7 dias de antecedência. Nos meses mais curtos, a cobrança fica no último dia do mês.
- Para autorizar o primeiro lembrete, ative a opção na assinatura, salve e toque em **Permitir notificações** no painel **Assinaturas**. Preferências cadastradas anteriormente aparecem no mesmo painel. Se a permissão estiver bloqueada, use **Abrir Ajustes**. A preferência também fica disponível na web, e os avisos são entregues no app instalado.
- O app reconcilia os lembretes na abertura, ao voltar ao primeiro plano e quando as assinaturas mudam. O logout limpa os lembretes da conta neste aparelho. A fila é renovada para até seis cobranças por assinatura quando o app é usado. No iOS, os avisos mais próximos têm prioridade dentro do limite de 64 notificações pendentes.
- No Android, use um build nativo do NextWatch. Quando o Android restringir alarmes exatos, o aviso poderá chegar depois das 9h. Para liberar o horário exato em versões compatíveis, use **Ajustes → Apps → Acesso especial → Alarmes e lembretes → NextWatch**. Os nomes dos menus variam por fabricante. [Expo Notifications no SDK 57](https://docs.expo.dev/versions/v57.0.0/sdk/notifications/) · [Alarmes no Android](https://developer.android.com/develop/background-work/services/alarms)

#### Validação manual dos lembretes

1. Instale um build nativo com `npm run android` ou, em um Mac com Xcode, `npm run ios -- --device`. Entre em uma conta de teste que já tenha uma assinatura ativa com lembrete ligado. Ao abrir o app, confirme que a permissão só é pedida quando você toca em **Permitir notificações** no painel **Assinaturas**.
2. Recuse a permissão e confira a mensagem no painel. Use **Permitir notificações** novamente se a opção estiver disponível, ou **Abrir Ajustes** para habilitar as notificações do NextWatch. Volte ao app e confira o selo **Lembrete ativo**.
3. Em um aparelho de teste, poucos minutos antes das 9h locais, salve uma assinatura ativa com cobrança no dia seguinte e antecedência de **1 dia**. Se precisar escolher uma data para o teste, use o dia 14 às 8h58 e cobrança no dia 15. Coloque o app em segundo plano e confira, às 9h, que chegou um único aviso com o serviço e a data do dia 15. Restaure os ajustes automáticos de data e hora depois do teste.
4. Repita com a assinatura pausada, excluída, com o lembrete desligado ou após sair da conta. O aviso previsto para aquele ciclo deve desaparecer. Para verificar o fuso, agende com um fuso, coloque o app em segundo plano, mude para outro antes do horário e confira a entrega às 9h do novo fuso.

### Minha Lista e Histórico de Sorteios
- Coleção persistente de títulos salvos para assistir depois (`Minha Lista`).
- Histórico cronológico dos últimos sorteios realizados, com contagem e filtragem por ação tomada.

### Autenticação e Perfil
- Login e cadastro integrados ao Supabase Auth, com renovação automática da sessão e validação de senha. A recuperação de senha na tela de login é uma demonstração para o MVP.
- Armazenamento seguro de sessão no Keychain/Keystore nativo (`expo-secure-store`) e sincronização automática entre dispositivos quando conectado.

---

## Stack Tecnológica

| Camada | Tecnologia | Finalidade |
| :--- | :--- | :--- |
| Framework | React Native 0.86 + Expo SDK 57 | Base multiplataforma (Android, iOS e Web) |
| Linguagem | TypeScript ~6.0 | Tipagem estática |
| Roteamento | Expo Router ~57.0 | Navegação baseada em arquivos (Tabs, Stacks e Modais) |
| Backend e Auth | Supabase | Autenticação, PostgreSQL com RLS/RPCs, `pg_cron`/`pg_net` e Edge Functions |
| Catálogo Externo | TMDB API (v3/v4) | Sincronização semanal no Postgres (`sync-catalog`) e detalhes/busca via `tmdb-proxy` |
| Persistência Local | AsyncStorage e Expo SecureStore | Cache offline, fila de sincronização e tokens de sessão seguros |
| UI e Animações | React Native Reanimated, Expo Image e MaterialIcons | Transições fluidas, renderização otimizada de capas e ícones |

---

## Estrutura do Projeto

Veja o [diagrama de arquitetura](docs/ARCHITECTURE.md) para os fluxos de dados, autenticação e lembretes.

```text
NextWatch/
├── app/                          # Rotas baseadas em arquivos (Expo Router)
│   ├── (auth)/                   # Fluxos de login e cadastro
│   ├── (tabs)/                   # Abas principais (Início, Explorar, Perfil)
│   ├── title/[id].tsx            # Página de detalhes de um título
│   ├── draw-history.tsx          # Histórico de decisões da roleta
│   ├── my-list.tsx               # Coleção de títulos salvos
│   ├── subscriptions.tsx         # Painel de gestão de assinaturas
│   └── _layout.tsx               # Layout raiz e providers globais
├── assets/                       # Ícones, splash screens e recursos visuais
├── components/
│   ├── atoms/                    # Botões, inputs, tipografia, capas e logos
│   └── organisms/                # Cards e modais de detalhes e de assinaturas
├── constants/                    # Catálogo estático, provedores, tipografia e capas
├── contexts/                     # Estados globais (Auth, Catalog, DrawHistory, MyList, Subscriptions)
├── hooks/                        # Hooks customizados (useNetworkStatus)
├── scripts/                      # Utilitários de manutenção (fetch-tmdb-artwork.mts)
├── services/                     # Clientes de API, repositórios Supabase (catalogRepo, etc.) e cache
├── supabase/                     # Edge Functions (tmdb-proxy, sync-catalog) e migrations SQL com RLS/cron
└── utils/                        # Funções utilitárias (ordenação, busca, roleta, formatação)
```

---

## Configuração e Instalação

### Pré-requisitos

- **Node.js** `24.x` (recomendado gerenciar via `nvm`) e **npm**
- Aplicativo **Expo Go** instalado no dispositivo móvel ([Android](https://play.google.com/store/apps/details?id=host.exp.exponent) / [iOS](https://apps.apple.com/app/expo-go/id982107779)) ou emulador configurado

### 1. Clonar o repositório e instalar dependências

```bash
git clone https://github.com/arthurbonetti/NextWatch.git
cd NextWatch
npm ci
```

### 2. Configurar variáveis de ambiente

Crie o arquivo `.env.local` na raiz do projeto utilizando `.env.example` como base:

```bash
cp .env.example .env.local
```

Preencha as variáveis conforme o ambiente desejado:

```env
# Autenticação e sincronização (Supabase)
EXPO_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_sua_chave_publica

# Usada apenas localmente pelo script `npm run artwork` (nunca expor com EXPO_PUBLIC_)
TMDB_API_KEY=seu_token_tmdb_apenas_para_script_local
```

Para o catálogo dinâmico do aplicativo, configure o segredo `TMDB_API_TOKEN` diretamente nas **Edge Functions Secrets** do projeto Supabase (utilizado pelas funções `tmdb-proxy` e `sync-catalog`, sem expor a chave no bundle do cliente).

Para a sincronização automática via `pg_cron` + `pg_net` (incremental diária para lançamentos e completa a cada 7 dias), mantenha os segredos `project_url` (URL do projeto Supabase) e `catalog_sync_secret` cadastrados no **Supabase Vault** (as migrations `20261202120000_create_catalog_database.sql` e `20261202130000_add_incremental_catalog_sync.sql` já configuram `catalog_sync_secret` e o agendamento `sync-catalog-weekly`).

> **Nota:** Caso o backend Supabase não esteja configurado, o aplicativo utiliza o catálogo estático embutido como fallback. A variável `TMDB_API_KEY` é utilizada apenas pelo script auxiliar `npm run artwork`. Sem as credenciais do Supabase, os dados ficam restritos ao armazenamento local do dispositivo.

### 3. Iniciar o servidor de desenvolvimento

```bash
npm start
```

O servidor de desenvolvimento usa a porta **8080** por padrão. Na web, acesse [http://localhost:8080](http://localhost:8080). A URL local de autenticação do Supabase também está configurada para essa porta.

Para executar diretamente em plataformas específicas ou redes com restrições:

```bash
npm run web           # Abre no navegador
npm run start:tunnel  # Inicia via túnel Expo para dispositivos em redes distintas
```

---

## Scripts Disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm start` | Inicia o servidor Metro Bundler via Expo CLI. |
| `npm run start:tunnel` | Inicia o Expo Go utilizando túnel seguro. |
| `npm run android` | Compila e executa o projeto nativamente no Android. |
| `npm run ios` | Compila e executa o projeto nativamente no iOS. |
| `npm run web` | Executa a aplicação em ambiente web. |
| `npm run artwork` | Sincroniza metadados locais de capas via script `scripts/fetch-tmdb-artwork.mts`. |
| `npm run lint` | Executa a análise estática de código com ESLint. |

---

## Build Android (EAS)

O projeto possui os perfis `preview` (APK de distribuição interna) e `production` (AAB para publicação) configurados em [eas.json](./eas.json).

1. Autentique-se na CLI da Expo:
   ```bash
   npx eas-cli@latest login
   ```
2. Cadastre `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` no painel da Expo em **Project Settings → Environment Variables**. A chave do TMDB (`TMDB_API_TOKEN`) deve permanecer exclusivamente nos segredos do servidor Supabase (Edge Functions), nunca como `EXPO_PUBLIC_*`.
3. Inicie a compilação:
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```

Ao término da build, o link para download do `.apk` será exibido no terminal.

---

## Atribuição e Licença

- Metadados de filmes, séries, animes e disponibilidade em provedores de streaming são fornecidos por [The Movie Database (TMDB)](https://www.themoviedb.org/) e JustWatch.
- Este produto utiliza a API do TMDB, mas não é endossado nem certificado pelo TMDB.
- Projeto distribuído sob licença de uso privado e educacional.

### Recuperação de senha

`EXPO_PUBLIC_PASSWORD_RECOVERY_ENABLED=false` mantém “Esqueci minha senha” em modo demonstração, com aviso antes da simulação. Para enviar códigos, configure o [SMTP do Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp), aplique o [template de recuperação](supabase/templates/recovery.html) ao projeto e use `EXPO_PUBLIC_PASSWORD_RECOVERY_ENABLED=true` no build. Em desenvolvimento local, o Supabase CLI usa esse template e entrega as mensagens no Mailpit.

A pessoa pode solicitar um código no login e usar “Já tenho um código” para verificar o e-mail e redefinir a senha. A alteração de senha de quem já está autenticado fica disponível no perfil.

O link é opcional. Para oferecê-lo, configure também `EXPO_PUBLIC_RECOVERY_URL`, permita o callback HTTPS exato no Supabase Auth e publique as associações Android e iOS do domínio.
