# Auditoria técnica do NextWatch

**Base auditada** · commit `eee0b79` de `main`, em 1º de dezembro de 2026. Os caminhos abaixo partem da raiz do repositório. Cada tarefa inclui a evidência, os passos de correção e uma forma de verificar o resultado.

**Revisão do estado atual** · commit `1209ca6`, em 2 de dezembro de 2026. O logout sem rede foi corrigido e a recuperação de senha na tela de login é demonstrativa para o MVP. As migrações de assinaturas e histórico, o foco do diálogo e a carga paginada do catálogo foram implementados. O catálogo agora é sincronizado no PostgreSQL, com busca global e detalhes pelo proxy TMDB.

| Prioridade | Segurança | Otimização | Design | Total |
| --- | ---: | ---: | ---: | ---: |
| Alta | 7 | 2 | 2 | 11 |
| Média | 10 | 8 | 14 | 32 |
| Baixa | 3 | 2 | 3 | 8 |

A tabela registra os 51 achados originais, incluindo os concluídos. Na revisão atual, 21 itens permanecem abertos, incluindo etapas pendentes dos itens AUD-022 e AUD-029. A prioridade combina impacto, alcance e condições necessárias. **Alta** cobre riscos de sessão, implantação, perda perceptível de dados, barreiras de acesso e custos de grande alcance. **Média** cobre falhas em fluxos ou condições específicas. **Baixa** cobre melhorias localizadas e exposição indireta.

## Evidências e limites

- Foram revisados as rotas e componentes Expo/React Native, hooks, contextos, persistência offline, repositórios, proxy TMDB, migrações, scripts, configuração e lockfile. A revisão de segredos considerou padrões de credenciais e nomes de arquivos no histórico Git local. A chave publicável do Supabase faz parte do contrato do cliente. O segredo do TMDB é lido no servidor.
- Na auditoria original, **52 testes passaram**, assim como lint, TypeScript e exportação web. Na revisão do commit `1209ca6`, **102 testes passaram**, além do lint e do TypeScript sem emissão. A exportação original e as verificações com dependências do lockfile foram feitas em cópia temporária. O tipo das Edge Functions fica fora do tsconfig do app.
- O npm audit do lockfile registrou **9 pacotes sinalizados** (1 crítico, 3 altos e 5 moderados). Com `--omit=dev`, foram 7 (1 crítico, 3 altos e 3 moderados). Os números incluem pacotes que herdam avisos de dependências. As tarefas separam os quatro pacotes com avisos próprios por alcance no roteador, build e túnel.
- O login e o diálogo de recuperação foram exercitados localmente em Chrome, a **320 × 640** e **1280 × 800**, sem credenciais de produção. Também foram inspecionados os arquivos da exportação, as cores do tema e as permissões geradas pelo Expo. As demais telas foram avaliadas pelo código.
- Os limites de chamadas abaixo são deduzidos do fluxo. Os tamanhos vêm dos arquivos medidos. Latência real de consultas, FPS em dispositivos, configurações do Supabase hospedado e políticas efetivas do banco exigem validação em homologação. A auditoria não acessou contas de usuários nem executou testes de intrusão.

## Prioridade alta

1. [x] **AUD-001 · Garantir logout local quando a rede falha**

    **Segurança · Alta**  
    **Local** — `services/authService.ts:305,346` (restoreAuthSession, clearAuthSession) · `contexts/AuthContext.tsx:271` (signOut)

    O logout global ignora o erro devolvido pelo SDK. Em falha transitória, o SDK instalado conserva a sessão persistida. O contexto limpa a tela, mas a reabertura pode restaurar a conta em um aparelho compartilhado.

    **Como corrigir e verificar**

    1. Tratar tanto a exceção quanto o campo error do logout global. Em caso de falha, executar a saída local garantida pelo SDK e confirmar a remoção da sessão do armazenamento antes de anunciar sucesso.
    2. Informar separadamente se a revogação nos outros aparelhos ficou sem confirmação. Com uma sessão de teste, simular falha de rede, sair, encerrar e reabrir o app e verificar que a área privada exige login.

    **Verificação da Fase 2B.** Os testes exercitam o SDK instalado com falha retornada e exceção no logout global. Um novo cliente sobre o mesmo armazenamento inicia sem sessão. Falhas persistentes de exclusão impedem a confirmação na interface.

2. [ ] **AUD-002 · Vincular o retorno de recuperação ao app legítimo**

    **Segurança · Alta**  
    **Local** — `app.json:8` (expo.scheme) · `services/supabase.ts:52` (createClient) · `services/recoveryService.ts:76,128` (getPasswordResetRedirectUrl, validateAndPrepareRecoverySession)

    No build nativo o retorno usa o esquema personalizado nextwatch. O cliente mantém o fluxo implícito padrão e aceita tokens de acesso e renovação no link. Um segundo aplicativo que registre o mesmo esquema pode receber o retorno se o sistema o encaminhar a ele. [RFC 8252, seções 7 e 8](https://datatracker.ietf.org/doc/html/rfc8252#section-7.2).

    **Como corrigir e verificar**

    1. Configurar um domínio HTTPS de recuperação, verificar sua associação no Android e no iOS e cadastrar o callback exato no Supabase Auth.
    2. Usar PKCE, preservar o verificador no cliente iniciador e trocar o código uma única vez. Definir o fluxo de uso em outro dispositivo, por exemplo um código de recuperação digitável. Expirar a compatibilidade com links antigos dentro da validade já emitida.
    3. Validar abertura a frio e com o app aberto nos dois sistemas, expiração, segundo uso e retorno em navegador sem o app instalado.

    **Estado do MVP.** A tela “Esqueci minha senha” apenas simula a solicitação e informa que nenhum e-mail é enviado e nenhuma senha é alterada. A interface não oferece entrada de código. O código de recuperação real e seus testes permanecem no projeto, mas a solicitação não está conectada à tela do MVP.

    **Pendente para recuperação real.** Reconectar o fluxo à interface, configurar o envio e o template no Supabase e verificar a recuperação completa. Para usar links HTTPS no aplicativo, também é necessário um domínio associado, o callback cadastrado e testes em Android, iOS e navegador. O SDK foi exercitado anteriormente com PKCE e código digitado em uma instância local isolada do Supabase Auth v2.198.0. O template e a configuração hospedada não foram alterados.

3. [x] **AUD-003 · Exigir prova de recuperação antes de trocar a senha**

    **Segurança · Alta**  
    **Local** — `hooks/usePasswordRecovery.ts:47,86` (usePasswordRecovery) · `services/recoveryService.ts:168,197` (validateAndPrepareRecoverySession, completePasswordRecovery) · `contexts/AuthContext.tsx:37,307` (readPersistedRecoveryLock, beginPasswordRecoveryLock)

    O bloqueio de navegação é gravado antes da troca do código. Após erro e recarga, o hook pode derivar um identificador de recuperação dessa flag. O serviço também aceita identificador ausente e tenta atualizar a senha da sessão principal. O impacto depende de já existir uma sessão e da política de reautenticação do servidor.

    **Como corrigir e verificar**

    1. Manter a flag apenas para navegação. Emitir uma autorização de recuperação vinculada à sessão, ao usuário e à validade somente após confirmação do serviço. Torná-la obrigatória na troca de senha.
    2. Invalidar a autorização em falha, cancelamento, expiração ou troca de usuário. Isolar a troca assíncrona para que sua conclusão tardia não substitua a sessão principal.
    3. Cobrir link válido, inválido, timeout e recarga com sessão normal. Apenas a autorização confirmada deve habilitar a operação.

4. [x] **AUD-004 · Reconstituir o esquema privado de assinaturas e histórico**

    **Segurança · Alta**  
    **Local** — `supabase/migrations/20261117010000_harden_user_tables_and_rls.sql:5` (public.user_subscriptions) · `services/repositories/subscriptionsRepo.ts:76` (upsertSubscription) · `services/repositories/drawHistoryRepo.ts:14,47` (TABLE_NAME, fetchDrawHistory)

    Em banco novo a migração altera user_subscriptions antes de sua criação. O histórico usa user_draw_history, cujo DDL e políticas de acesso por linha (RLS) estão ausentes. O filtro user_id no cliente não estabelece autorização. A implantação atual pode ter configuração manual.

    **Como corrigir e verificar**

    1. Levantar em homologação colunas, chaves, índices, grants e políticas existentes. Versionar um baseline compatível com bases novas e já migradas, criando assinaturas antes de seu primeiro ALTER, com unicidade por usuário e assinatura.
    2. Criar o histórico com FK a auth.users, validação dos campos, índice por usuário e data e chave de evento do item sobre reenvios. Restringir privilégios e usar auth.uid() para leitura, inserção, alteração e exclusão, incluindo WITH CHECK.
    3. Reconstruir um Supabase descartável desde o início. Validar o fluxo legítimo de duas contas, o isolamento entre elas e o bloqueio de acesso anônimo nas duas tabelas.

5. [x] **AUD-005 · Proteger a cota do proxy TMDB por identidade**

    **Segurança · Alta**  
    **Local** — `supabase/config.toml` (`functions.tmdb-proxy`) · `supabase/migrations/20261203120000_audit_005_tmdb_proxy_rate_limits.sql` (`private.tmdb_proxy_rate_limits`, `public.consume_tmdb_proxy_quota`) · `supabase/functions/tmdb-proxy/index.ts` (`verifySessionJwt`, `consumeSharedQuota`, `Deno.serve`) · `services/supabase.ts` (`getSupabaseAccessToken`) · `services/tmdb/client.ts` (`request`)

    O proxy aceita a chave pública distribuída no aplicativo. Ela identifica o projeto, mas qualquer portador pode consumir as chamadas da função e a franquia TMDB. A lista de endpoints limita o destino e não há cota compartilhada por usuário no código. [Chaves de API do Supabase](https://supabase.com/docs/guides/getting-started/api-keys).

    O catálogo principal agora vem do PostgreSQL. A busca global e os detalhes ainda usam o proxy, e a sincronização centralizada também consome a franquia do TMDB.

    **Concluído** — `supabase/config.toml` ativou `verify_jwt = true`, `services/tmdb/client.ts` envia o token Bearer da sessão autenticada (com renovação automática via `getSupabaseAccessToken` em `401`) e a Edge Function `tmdb-proxy` valida assinatura, emissor, papel (`authenticated`) e validade do JWT via `auth.getClaims` antes de consultar cache ou TMDB. A migração `20261203120000_audit_005_tmdb_proxy_rate_limits.sql` adicionou cota compartilhada por usuário (`user:<id>`), entrada global (`global:ingress`) e orçamento global de upstream (`global:upstream`) com resposta `429` + `Retry-After` e fallback local em memória caso o RPC esteja indisponível. Testes em `__tests__/tmdb.test.mts` cobrem sessão válida, expirada (com relógio controlado), ausente, `anon`, assinatura inválida e esgotamento de cota/orçamento.

    **Como corrigir e verificar**

    1. Como a interface exige sessão para o catálogo, enviar o token da sessão e validar assinatura, emissor e validade na função antes de consultar cache ou TMDB. Manter o segredo do upstream exclusivamente no servidor.
    2. Aplicar limites compartilhados para pedidos de entrada e por usuário, além de um orçamento global de chamadas ao TMDB. Devolver 429 com Retry-After e registrar contagens sem credenciais.
    3. Conferir com testes unitários de autorização e relógio controlado o comportamento para sessão válida, expirada, ausente e orçamento esgotado.

6. [ ] **AUD-006 · Atualizar o decodificador de URLs do roteador**

    **Segurança · Alta**  
    **Local** — `package.json:32` (expo-router) · `package-lock.json:5418,6558,10506` (decode-uri-component, expo-router, query-string)

    Expo Router 57.0.32 usa query-string 7.1.3 na conversão de URLs em estado de navegação. O lock resolve decode-uri-component 0.2.2, afetado por dois avisos de consumo excessivo de CPU. Links recebidos pelo app tornam esse caminho relevante. [Aviso sobre a decodificação](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr) e [aviso complementar](https://github.com/advisories/GHSA-qr28-fpjm-wq7f).

    **Como corrigir e verificar**

    1. Selecionar uma combinação compatível de Expo e Router cuja árvore deixe as duas faixas afetadas. Conferir o caminho resolvido com npm explain decode-uri-component e atualizar o lockfile.
    2. Executar npm ci, npm audit, exportação web e testes de navegação por link, com parâmetros acentuados e recuperação de senha, nas plataformas suportadas.

7. [ ] **AUD-007 · Corrigir cross-spawn na cadeia de build**

    **Segurança · Alta**  
    **Local** — `package-lock.json:5318` (cross-spawn via @expo/spawn-async e ferramentas Node) · `package.json:6` (scripts Expo e lint)

    O lock fixa 7.0.6. O aviso crítico depende da execução de arquivos batch no Windows com argumentos não confiáveis. A exposição aqui está nas ferramentas da equipe e da CI que satisfaçam essas condições. [Aviso de cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).

    **Como corrigir e verificar**

    1. Atualizar a resolução para uma versão corrigida a partir de 7.1.0 compatível com os consumidores. Confirmar todas as cópias com npm ls cross-spawn e identificar jobs Windows que processem contribuições externas.
    2. Validar a instalação limpa, o lint e o build nas plataformas da equipe. Reexecutar npm audit e confirmar a remoção desse aviso.

8. [ ] **AUD-008 · Preservar alterações de assinaturas e avaliações sem rede**

    **Design · Alta**  
    **Local** — `hooks/useSubscriptions.ts:53,70,115` (useSubscriptions) · `app/subscriptions.tsx:60` (handleSaveSubscription) · `hooks/usePersonalRating.ts:59,78` (usePersonalRating) · `services/repositories/ratingRepo.ts:76` (fetchTitleRating) · `components/organisms/PersonalRatingModal.tsx:115` (PersonalRatingModal)

    A interface confirma a ação otimista antes da persistência. Resultados temporários não entram em fila durável e a leitura seguinte pode sobrescrever a mudança. Nas notas, a leitura também confunde ausência remota com falha, preservando localmente uma nota removida em outro aparelho.

    **Como corrigir e verificar**

    1. Persistir alterações e exclusões pendentes por usuário e entidade antes de fechar o editor. Reaproveitar a fila de operações do app, preservar a última edição e sincronizar ao reconectar antes de aceitar o retrato remoto.
    2. Distinguir leitura indisponível, registro removido e sucesso. Exibir pendência, confirmar após persistência e restaurar os caches individuais e agregados em rejeição definitiva, com opção de repetir.
    3. Validar criação, edição, pausa e exclusão sem rede, reinício e reconexão. Alterar duas vezes o mesmo item e excluir uma nota em outro aparelho.

9. [x] **AUD-009 · Manter o foco dentro do diálogo aberto**

    **Design · Alta**  
    **Local** — `components/atoms/ModalPortal.tsx:71,99` (ModalPortalHost) · `components/atoms/AnimatedModalShell.tsx:557` (AnimatedModalShell) · `app/(auth)/login.tsx:241` (LoginScreen)

    Em Chrome a 320 e 1280 px, abrir “Esqueci minha senha” manteve o foco no disparador. Tab passou por senha, Entrar e Criar conta atrás da janela antes de chegar à recuperação. O portal trata Escape, mas não expõe um diálogo nomeado nem torna o fundo inerte. [Padrão WAI de diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

    **Como corrigir e verificar**

    1. Dar ao painel superior semântica de diálogo modal, nome a partir do título e foco inicial no campo ou título. Suspender a interação com o fundo e com diálogos cobertos.
    2. Conter Tab e Shift+Tab na camada superior. Ao fechar por Escape, gesto ou botão, devolver foco ao disparador. Repetir a sequência nas duas larguras e com leitor de tela.

10. [x] **AUD-010 · Carregar o catálogo conforme o uso**

    **Otimização · Alta**  
    **Local** — `services/tmdb/constants.ts:3` (MAX_PAGES_PER_ENDPOINT) · `services/tmdb/details.ts:87` (fetchAllCatalogForProviders) · `hooks/useCatalog.ts:37` (useCatalog)

    A entrada agenda até 60 páginas de filmes e 60 de TV por streaming resolvido. Três serviços podem gerar até 360 consultas discover antes de qualquer rolagem, além da resolução de provedores e de retries. Até seis trabalhadores consomem a fila e os lotes substituem o conjunto inteiro em memória.

    **Concluído** — O catálogo é sincronizado no PostgreSQL. Explorar consulta páginas de 30 títulos conforme a rolagem, e a roleta consulta candidatos separadamente no banco. O carregador TMDB anterior permanece no código e nos testes, sem chamadas pelas telas atuais. A estimativa de 360 consultas descreve o fluxo original.

    **Como corrigir e verificar**

    1. Validar a paginação, a troca de filtros e o cancelamento no fluxo com PostgreSQL.
    2. Em homologação, medir as consultas até a primeira tela e após rolagem e validar a distribuição da roleta com o catálogo sincronizado.

11. [x] **AUD-011 · Buscar médias de avaliação apenas para cartões próximos**

    **Otimização · Alta**  
    **Local** — `app/(tabs)/explore.tsx:49` (ExploreScreen) · `app/my-list.tsx:117` (MyListScreen) · `hooks/useTitleRatingSummary.ts:57` (useTitleRatingSummaries) · `services/repositories/ratingRepo.ts:149` (fetchTitleRatingStatsBatch) · `utils/ratingSummaryWindow.ts:87` (createRatingSummaryBatchCoordinator)

    Cada conjunto completo de IDs gera outra chave de consulta. Filtros e lotes progressivos refazem seleções sequenciais de 100 títulos, inclusive para itens fora da tela. Mil IDs exigem dez seleções por combinação antes de considerar novas combinações.

    **Concluído** — Explorar e Minhas Listas enviam apenas os cartões visíveis com janela de antecipação; `useTitleRatingSummaries` deduplica IDs ausentes/vencidos, grava diretamente no cache individual `titleRatingSummary`, propaga `AbortSignal` ao repositório e cancela lotes sem interseção ao filtrar ou trocar de aba. Testes unitários cobrem janelas de 1.000 IDs, deduplicação, invalidação individual e abort entre chunks.

    **Como corrigir e verificar**

    1. Enviar os IDs visíveis e uma pequena janela de antecipação. Deduplicar por ID, consultar só médias ausentes ou vencidas e alimentar o cache individual existente.
    2. Passar o sinal de cancelamento ao repositório e invalidar a média do título alterado. Contar seleções ao filtrar, rolar e voltar a uma página já visitada.

## Prioridade média

12. [x] **AUD-012 · Tornar privadas as fotos pessoais de perfil**

    **Segurança · Média**  
    **Local** — `supabase/migrations/20261203120100_audit_012_013_private_avatars.sql` (bucket `avatars` privado) · `services/repositories/profileRepo.ts` (`resolveSignedAvatarUrl`, `uploadCustomAvatar`, `deleteCustomAvatar`, `reconcilePendingAvatarDeletions`) · `hooks/useProfile.ts` (`useProfile`) · `services/queryKeys.ts` (`avatarSignedUrl`)

    Os perfis têm RLS individual, mas qualquer pessoa com a URL da foto pode lê-la. O upload define cache de um ano e a exclusão ignora o erro retornado pelo Storage. [Buckets públicos e privados](https://supabase.com/docs/guides/storage/buckets/fundamentals).

    **Concluído** — A migração `20261203120100_audit_012_013_private_avatars.sql` tornou privado (`public = false`) o bucket `avatars` com acesso restrito à pasta `<auth.uid()>/`. `profileRepo.ts` e `useProfile.ts` passaram a persistir apenas o caminho (`avatarPath`), removendo URLs públicas e usando URLs assinadas curtas (`300s`) renovadas automaticamente em `avatarSignedUrl`, além de ajustar `cacheControl` do upload para `300s`, tratar falhas em `deleteCustomAvatar` e enfileirar exclusões falhas para reconciliação durável.

    **Como corrigir e verificar**

    1. Migrar fotos para acesso privado com política da pasta do titular. Persistir o caminho e obter uma URL assinada curta ou baixar com autenticação. Renovar o acesso ao expirar.
    2. Ajustar cache, tratar erros de exclusão e reconciliar objetos antigos. Verificar substituição da foto, expiração do link e comportamento de URLs antigas considerando cópias em cache.

13. [x] **AUD-013 · Validar o upload de avatar no servidor**

    **Segurança · Média**  
    **Local** — `supabase/migrations/20261203120100_audit_012_013_private_avatars.sql` (`user_profiles_avatar_owner_check`, políticas e cota de `storage.objects`) · `utils/avatarImage.ts` (`extractAvatarImageDimensions`, `validateAvatarBytes`, `isAvatarOwnedByUser`) · `services/repositories/profileRepo.ts` (`uploadCustomAvatar`, `upsertUserProfile`)

    O bucket restringe tamanho por objeto e MIME declarado. A inspeção dos bytes acontece no app, enquanto a política de inserção verifica a pasta. Também é possível acumular vários objetos sem cota por conta no projeto.

    **Concluído** — A migração `20261203120100_audit_012_013_private_avatars.sql` adicionou `user_profiles_avatar_owner_check` garantindo que `avatar_path` pertença à pasta do titular, restringiu uploads e atualizações em `storage.objects` à profundidade 1 com nome padronizado e impôs cota máxima de 5 objetos por usuário na pasta. Em `utils/avatarImage.ts` e `profileRepo.ts`, a admissão valida assinatura binária (JPEG, PNG, WebP), tamanho e dimensões reais extraídas dos bytes (`<= 4096 px`), além de verificar propriedade em `upsertUserProfile`. Testes em `__tests__/avatarProfile.test.mts` e `__tests__/profileRepo.test.mts` cobrem validação binária, renovação de URL assinada e reconciliação de exclusões.

    **Como corrigir e verificar**

    1. Centralizar a admissão em um fluxo autenticado com pasta temporária privada. Verificar dono, tamanho real, dimensões e decodificação da imagem, gerando a versão aceita pelo serviço.
    2. Aplicar cota por conta, limitar gravações diretas à área temporária e remover órfãos após erro ou substituição. Testar imagens válidas de cada formato, arquivo corrompido e limites.

14. [x] **AUD-014 · Validar corpo e parâmetros antes do processamento do proxy**

    **Segurança · Média**  
    **Local** — `supabase/functions/tmdb-proxy/index.ts:252,292` (readJsonBody, parseParams)

    A função lê todo o corpo antes de aplicar limites nos valores. O cast aceita JSON nulo e o acesso subsequente a endpoint pode gerar 500. Alguns parâmetros arbitrários ou sem efeito para a rota fragmentam o cache.

    **Concluído** — O proxy exige JSON, limita a leitura a 4 KiB e valida tipos, faixas e parâmetros por rota antes do cache. Os testes cobrem 400, 413 e 415, inclusive corpo em fluxo sem Content-Length, e verificam a equivalência das chaves para parâmetros normalizados.

    **Como corrigir e verificar**

    1. Exigir JSON e limitar os bytes efetivamente lidos, inclusive sem Content-Length. Validar objeto não nulo, tipos, endpoint e parâmetros esperados por rota, com limites de tamanho, faixas e enumerações.
    2. Devolver 400, 413 ou 415 conforme o caso antes da leitura do cache. Cobrir com testes unitários de fronteira e verificar que entradas equivalentes têm a mesma chave canônica.

15. [x] **AUD-015 · Declarar privilégios mínimos para progresso e notas**

    **Segurança · Média**  
    **Local** — `supabase/migrations/20261118000000_create_user_series_progress.sql:13` (user_series_progress) · `supabase/migrations/20261123000000_create_user_title_ratings.sql:13` (user_title_ratings) · `supabase/migrations/20261126000000_add_title_rating_stats_and_indexes.sql:25,33` (title_rating_stats, private.apply_title_rating_delta, private.sync_title_rating_stats)

    As migrações somam GRANTs sem retirar privilégios padrão anteriores. Assim, as permissões efetivas dependem da configuração inicial do projeto. As funções SECURITY DEFINER também não restringem EXECUTE explicitamente. O alcance depende das ACLs do banco e do acesso ao esquema private. [Segurança da Data API](https://supabase.com/docs/guides/api/securing-your-api).

    **Como corrigir e verificar**

    1. Em nova migração, revogar grants de PUBLIC, anon e authenticated nessas tabelas e conceder somente DML necessário nas tabelas pessoais e SELECT no agregado. Restringir uso do esquema privado e execução direta das funções.
    2. Conferir ACLs e privilégios efetivos das três roles em homologação. Salvar, editar e remover uma avaliação pela aplicação e confirmar que o trigger mantém a média.

16. [x] **AUD-016 · Limitar a estrutura e o volume dos dados de progresso**

    **Segurança · Média**  
    **Local** — `supabase/migrations/20261118000000_create_user_series_progress.sql:6` (coluna progress) · `services/repositories/progressRepo.ts:18` (sanitizeProgressObject) · `supabase/migrations/20261117010000_harden_user_tables_and_rls.sql:115` (campos genres e services de user_my_list)

    O banco aceita qualquer objeto JSON para progresso. O cliente percorre e ordena arrays recebidos. Nas listas, a cardinalidade dos arrays tem limite, mas cada texto pode ser grande. A RLS separa titulares sem limitar o volume por registro.

    **Como corrigir e verificar**

    1. Definir limites de bytes, temporadas, episódios e comprimento por texto a partir do catálogo suportado. Validar estrutura, inteiros e duplicatas no banco e no adaptador, preservando a temporada 0 usada por filmes.
    2. Levantar e reconciliar dados legados antes de validar as constraints. Testar um filme, uma série longa e valores imediatamente além dos limites.

17. [x] **AUD-017 · Remover a permissão de microfone do seletor de fotos**

    **Segurança · Média**  
    **Local** — `app.json` (plugin `expo-image-picker`) · `services/avatarPickerService.ts:14` (`pickAvatarAssetFromLibrary`)

    A configuração introspectada do Expo declara RECORD_AUDIO no Android e NSMicrophoneUsageDescription no iOS. O único fluxo disponível seleciona imagens da galeria.

    **Concluído** — `app.json` configurou `"microphonePermission": false` no plugin `expo-image-picker` (junto a `"cameraPermission": false`), e a introspecção com `npx expo config --type introspect --json` confirmou ausência de `android.permission.RECORD_AUDIO` e `NSMicrophoneUsageDescription`. Verificado também em `__tests__/networkConnectivity.test.mts`.

    **Como corrigir e verificar**

    1. Definir microphonePermission como false no plugin e manter o seletor restrito a imagens. Reservar a solicitação de acesso à biblioteca às plataformas e operações que precisem dela.
    2. Gerar a configuração nativa e conferir o manifesto mesclado e o Info.plist. Verificar seleção, recusa e cancelamento em Android e iOS.

18. [ ] **AUD-018 · Reproduzir a política de autenticação no backend**

    **Segurança · Média**  
    **Local** — `supabase/config.toml:1` (configuração do projeto) · `services/authService.ts:39,171,280` (checkAuthRateLimit, registerAccount, requestPasswordReset) · `types/auth.ts:62` (isStrongPassword)

    As regras de força da senha e o contador de tentativas presentes no cliente não garantem a política do servidor. O TOML versionado configura apenas o proxy. Os limites, requisitos e URLs reais do ambiente hospedado precisam ser conferidos.

    **Como corrigir e verificar**

    1. Confrontar configurações de Auth em homologação com os requisitos da interface, incluindo confirmação de e-mail, redirects, proteção das trocas de senha e limites por operação.
    2. Versionar as opções suportadas pela CLI, documentar as que dependem do painel e testar as regras diretamente pelo SDK em ambiente isolado. Alinhar as mensagens de validação aos requisitos efetivos.

    **Fase 2B, pendente de conferência hospedada.** O endpoint público do projeto vinculado confirmou cadastro por e-mail habilitado e confirmação automática. A política versionada exige pelo menos oito caracteres com letra e número para novas senhas, protege a alteração de senha e fixa limites por operação. O SDK foi exercitado contra o Auth v2.198.0 isolado para cadastro, rejeição de senha fraca, exigência da senha atual, recuperação e novo login.

    Falta conferir no painel de homologação a força da senha, a reautenticação, os limites de envio e verificação, as URLs, o SMTP e o template de recuperação. A consulta administrativa por CLI exigiu credencial. A configuração e o template hospedados não foram alterados.

19. [x] **AUD-019 · Paginar coleções pessoais sem perder itens no cache**

    **Otimização · Média**  
    **Local** — `services/repositories/myListRepo.ts` (`fetchMyListPage`, `fetchMyList`) · `services/repositories/progressRepo.ts` (`fetchWatchedProgressPage`, `fetchAllWatchedProgress`, `fetchWatchedProgressIdsPage`, `fetchAllWatchedProgressIds`) · `utils/paginatedCollection.ts` (`collectPaginatedPages`, `reconcilePaginatedItems`) · `hooks/useMyList.ts` (`useMyList`)

    As consultas tratam a primeira resposta como coleção completa. Quando a conta ultrapassa o limite de linhas da Data API, itens antigos somem da interface e a sincronização pode substituir o cache local por dados parciais.

    **Concluído** — `myListRepo` e `progressRepo` paginam todas as páginas com cursor estável keyset `(created_at DESC, title_id DESC)` / `(updated_at DESC, title_id DESC)` e propagação de `AbortSignal`. Quando uma página intermediária falha ou é abortada (`complete: false`), `useMyList` e o índice de progresso preservam o cache local e itens antigos via `reconcilePaginatedItems` sem sobrescrever o armazenamento persistido nem disparar migração parcial. Testes em `__tests__/paginatedCollections.test.mts` cobrem empates de data na fronteira de página, falha parcial, cancelamento e reconciliação.

    **Como corrigir e verificar**

    1. Usar páginas ordenadas com cursor estável por data e title_id, filtrando por usuário. Preservar páginas existentes e operações locais até completar a reconciliação.
    2. Usar um limite de página pequeno em homologação, incluir datas empatadas e verificar a última página e o retorno offline. Conferir o plano com EXPLAIN (ANALYZE, BUFFERS) antes de adicionar índice composto.

20. [x] **AUD-020 · Reduzir leituras completas do progresso após marcar um episódio**

    **Otimização · Média**  
    **Local** — `utils/progressIndexStore.ts` (`createProgressIndexStore`) · `hooks/useSeriesProgress.ts` (`useSeriesProgress`, `useWatchedProgressIds`, `useWatchedProgressSummary`) · `services/repositories/progressRepo.ts` (`fetchAllWatchedProgressIds`) · `hooks/useProfileSummary.ts` (`useProfileSummary`) · `hooks/useRouletteFlow.ts` (`useRouletteFlow`)

    O resumo percorre as chaves de todo o AsyncStorage e lê os mapas de progresso da conta. Foco e invalidações após mudanças pequenas repetem o trabalho, embora a mutação já atualize o cache do título.

    **Concluído** — `createProgressIndexStore` mantém um índice local por usuário (`@nextwatch/series-progress-index:<scope>`) populado uma única vez a partir das chaves legadas e atualizado junto à mutação de episódio/temporada, evitando novas chamadas a `AsyncStorage.getAllKeys()`. `useSeriesProgress` atualiza diretamente o cache individual, a lista completa e o resumo (`watchedProgressSummary`) sem revalidar a coleção inteira em `onSettled`. `useProfileSummary` e `useRouletteFlow` usam `useWatchedProgressSummary` (índice de 1 chave + consulta paginada leve `title_id,updated_at` sem JSONB `progress` e com `minIntervalMs` no foco). Testes em `__tests__/progressIndexStore.test.mts` verificam bootstrap único, leitura indexada, pendências e reconciliação parcial/completa.

    **Como corrigir e verificar**

    1. Manter índice local de títulos e pendências por usuário, populado uma vez para dados antigos. Atualizá-lo junto à alteração do episódio e revalidar o título afetado.
    2. Carregar para o resumo apenas as contagens ou a página necessária. Medir leituras e bytes para marcar um episódio e alternar entre Perfil e Minha Lista numa conta com várias séries.

21. [x] **AUD-021 · Virtualizar arquivos pessoais e temporadas longas**

    **Otimização · Média**  
    **Local** — `app/my-list.tsx:294,328` (MyListScreen) · `app/draw-history.tsx:148` (DrawHistoryScreen) · `components/organisms/TitleDetails/SeriesSeasonsSection.tsx:119,302` (SeasonAccordion) · `hooks/useCatalog.ts:372,440` (useTitlesDurations, useTitlesByIds) · `hooks/useSeriesProgress.ts:278` (useSeriesProgress)

    As telas montam coleções inteiras em ScrollView e podem iniciar consultas de detalhes ou duração para toda a aba. O histórico alcança 100 cartões. Na temporada aberta cada linha procura o episódio em um array de assistidos.

    **Concluído** — `MyListScreen` e `DrawHistoryScreen` passaram a usar `FlatList` com janela de renderização, mantendo abas independentes montadas após a primeira visita para preservar rolagem e estado. Durações e detalhes auxiliares restringem-se à janela ativa, `SeasonAccordion` gera fallback sob demanda em lotes de 30 episódios e `useSeriesProgress` indexa episódios assistidos em `Set` por temporada.

    **Como corrigir e verificar**

    1. Usar FlatList ou SectionList com chave estável, cabeçalho e janela de renderização. Buscar dados auxiliares para a aba visível e sua próxima janela. Gerar episódios de fallback ao expandir e indexar assistidos em Set por temporada.
    2. Medir cartões montados, chamadas de detalhes e fluidez da rolagem com 200 itens e uma temporada longa. Conferir que mudar a aba ou marcar episódios preserva a posição e o estado.

22. [ ] **AUD-022 · Entregar resultados de busca antes da consulta às plataformas**

    **Otimização · Média**  
    **Local** — `services/tmdb/search.ts:52` (searchCatalogTitles) · `services/tmdb/providers.ts:64` (fetchTitleProvidersInBrazil) · `hooks/useCatalog.ts:180` (useCatalogSearch)

    Duas pesquisas, de filmes e TV, são seguidas por até 16 consultas de disponibilidade. Os resultados básicos já são publicados antes do enriquecimento, que ainda ocorre independentemente dos cartões visíveis.

    **Primeira etapa concluída** — Cada resposta de filmes ou TV é publicada assim que chega. Uma falha em uma das consultas preserva os resultados da outra. A disponibilidade dos 16 títulos mais relevantes é publicada progressivamente, com até seis consultas simultâneas.

    **Como corrigir e verificar**

    1. Manter a publicação progressiva e consultar provedores por título/região apenas para cartões visíveis, com cache e concorrência limitada.
    2. Simular respostas de provedores lentas e troca rápida de termo. Confirmar que os títulos aparecem primeiro e que os dados antigos não entram na busca atual.

23. [x] **AUD-023 · Cancelar a requisição real e respeitar o intervalo do servidor**

    **Otimização · Média**  
    **Local** — `hooks/useCatalog.ts:37,180` (useCatalog, useCatalogSearch) · `services/tmdb/client.ts:86` (request) · `utils/http.ts:15` (withRequestTimeout)

    Em vários loaders o cancelamento só encerra a espera do React Query. O HTTP continua, e o helper encerra o timeout ao receber os cabeçalhos, antes da leitura do corpo. O proxy descarta Retry-After e o cliente reduz a espera máxima a três segundos.

    **Escopo concluído** — O cancelamento da busca, do catálogo e dos detalhes chega ao fetch e à leitura do corpo. Uma carga já cancelada é rejeitada antes de começar. O proxy expõe Retry-After e o cliente encerra a tentativa quando o prazo informado supera 15 segundos.

    **Como corrigir e verificar**

    1. Propagar AbortSignal da consulta por todos os loaders até fetch e consumo do corpo. Distinguir cancelamento solicitado de timeout. Encerrar trabalho e retries quando não houver observadores.
    2. Repassar e expor Retry-After na web. Tratar segundos e data HTTP. Se a espera exceder o orçamento da interação, reagendar ou devolver o controle à tela. Usar atraso com variação quando o servidor não der prazo.
    3. Testar navegação rápida, corpo lento e 429 com prazo de 30 segundos. Verificar o encerramento das chamadas e a ausência de nova tentativa antes do prazo.

24. [x] **AUD-024 · Evitar duplicação de chamadas em cache frio**

    **Otimização · Média**  
    **Local** — `supabase/functions/tmdb-proxy/index.ts:341,544` (buildCanonicalCacheKey, inFlightRequests)

    Chamadas simultâneas para a mesma chave podem observar ausência em L1 e L2 e consultar o TMDB várias vezes antes da primeira gravação.

    **Concluído** — Parâmetros equivalentes produzem a mesma chave. Testes com cache frio confirmam que solicitações concorrentes no mesmo isolate compartilham uma leitura do L2 e uma consulta ao TMDB. Após falha, uma nova chamada pode tentar novamente.

    **Como corrigir e verificar**

    1. Registrar no isolate uma promessa em andamento por chave canônica ao iniciar a leitura do L2. Compartilhar o resultado serializado entre os solicitantes e criar uma Response por consumidor.
    2. Remover a entrada ao concluir ou falhar e limitar o número em andamento. Com fetch simulado, verificar uma leitura por chave concorrente e recuperação após erro.

25. [x] **AUD-025 · Desbloquear a primeira tela e reduzir os arquivos exportados**

    **Otimização · Média**  
    **Local** — `app/_layout.tsx` (`RootLayoutShell`, `APP_FONTS`) · `constants/typography.ts` (`FONT_FAMILIES`) · `components/atoms/AppIcon.tsx` (`AppIcon`) · `utils/iconFallback.ts` (`getFallbackIconGlyph`)

    A exportação web produziu um único JS de 3.511.625 bytes (880.145 com gzip local) e 33 TTF somando 3.128.252 bytes. O layout espera tema e sete fontes, que somam 881.008 bytes em disco, antes de montar a árvore. O volume exportado inclui pesos que o login não solicita.

    **Concluído** — `app/_layout.tsx` importa diretamente apenas os seis pesos de fonte usados por submódulo e configura `FontDisplay.SWAP`, reduzindo os arquivos `.ttf` na exportação web de **33 (3.128.252 bytes)** para **7 (881.008 bytes)**. Na web, `RootLayoutShell` não bloqueia a montagem da árvore aguardando `useFonts` ou `themeReady`, exibindo imediatamente fallbacks tipográficos legíveis definidos em `constants/typography.ts` e glifos de fallback na mesma caixa fixa em `AppIcon` enquanto `MaterialIcons` carrega ou em caso de falha.

    **Como corrigir e verificar**

    1. Importar os seis pesos pelos módulos específicos e conferir o inventário de fontes exportado. No nativo, avaliar fontes embutidas. Na web, renderizar conteúdo com fallback legível enquanto chegam as fontes e preservar ícones essenciais.
    2. Analisar os módulos da entrada e adiar carregamento de fluxos fora do login com divisão suportada pelo Expo. Reexportar, comparar JS e fontes efetivamente transferidos e medir primeiro conteúdo em cache frio, com fontes lentas e com falha.

26. [x] **AUD-026 · Evitar cópias grandes de imagens na seleção de avatar**

    **Otimização · Média**  
    **Local** — `services/avatarPickerService.ts` (`pickAvatarAssetFromLibrary`) · `hooks/useProfile.ts` (`prepareAvatarUpload`) · `utils/avatarImage.ts` (`validateAvatarMetadata`, `readBoundedResponseBytes`, `readAndValidateAvatarAsset`) · `app/edit-profile.tsx` · `app/onboarding/avatar.tsx`

    O seletor pede base64, decodifica o conteúdo inteiro em JavaScript e só depois confere o limite de 5 MB. O caminho por URI também lê o arquivo inteiro. Fotos grandes podem consumir múltiplas cópias na memória antes da rejeição.

    **Concluído** — `pickAvatarAssetFromLibrary` (compartilhado por `edit-profile.tsx` e `onboarding/avatar.tsx`) desativou `base64` (`base64: false`), valida tamanho e dimensões antes de manipular e redimensiona via `expo-image-manipulator` para até `384 px` em JPEG antes de ler os bytes. `readAndValidateAvatarAsset` e `readBoundedResponseBytes` validam metadados previamente e aplicam leitura limitada com checagem antecipada dos magic bytes (`12` bytes iniciais) sem alocar cópias em base64. Testes unitários em `__tests__/avatarProfile.test.mts` cobrem pré-validação, redimensionamento, corte antecipado em stream e leitura por `Blob`/URI.

    **Como corrigir e verificar**

    1. Consultar tamanho e dimensões disponíveis antes da leitura. Redimensionar para o maior avatar exibido e usar arquivo ou bytes diretamente quando a plataforma permitir. Manter a validação final de formato e tamanho.
    2. Testar seleção, recorte e cancelamento com fotos pequenas e grandes em aparelho de pouca memória. Comparar o pico de memória e confirmar o resultado após upload.

27. [x] **AUD-027 · Distinguir cadastro concluído de confirmação de e-mail pendente**

    **Design · Média**  
    **Local** — `services/authService.ts:173,185` (registerAccount) · `contexts/AuthContext.tsx:204,261` (runAuthAction, signUp) · `app/(auth)/register.tsx:79,129` (RegisterScreen)

    Quando o servidor cria o usuário, mas aguarda confirmação, registerAccount tenta login imediatamente. A tela pode informar falha no cadastro e incentivar nova tentativa para uma solicitação já aceita.

    **Como corrigir e verificar**

    1. Retornar estados distintos para sessão criada e solicitação recebida sem sessão. No segundo caso, apresentar orientação neutra para consultar o e-mail e permitir reenvio conforme o limite do servidor.
    2. Inicializar perfil e onboarding após sessão confirmada de novo usuário. Testar confirmação ligada e desligada, reenvio e endereço já cadastrado sem revelar a existência da conta.

28. [x] **AUD-028 · Mostrar apenas plataformas e metadados confirmados**

    **Design · Média**  
    **Local** — `services/tmdb/search.ts:116` (searchCatalogTitles) · `services/tmdb/mappers.ts:139` (mapMedia) · `hooks/useTitleDetailsController.ts:124,146` (allServices, safeDuration)

    Resultados sem confirmação de disponibilidade podem receber todas as assinaturas ativas ou Netflix. O detalhe une essas sugestões aos provedores reais e pode direcionar o usuário ao serviço errado. Uma série sem duração também recebe o texto “1 temporada” sem confirmação.

    **Como corrigir e verificar**

    1. Representar desconhecido, consulta em andamento, lista confirmada e ausência de serviço. Exibir “Assistir em” apenas para dados confirmados da região. Ajustar o modelo e a leitura de snapshots legados para permitir plataforma ausente.
    2. Usar duração ou total de temporadas apenas quando fornecidos. Testar título fora dos 16 enriquecidos, título sem oferta no Brasil, falha de rede e série com contagem desconhecida.

29. [ ] **AUD-029 · Distinguir falha, resultado parcial e ausência no catálogo**

    **Design · Média**  
    **Local** — `services/tmdb/details.ts:250,347,493` (fetchAllCatalogForProviders, loadTitleById) · `services/tmdb/search.ts:136` (searchCatalogTitles) · `services/tmdb/client.ts:24` (isUpstreamUnavailable) · `hooks/useCatalog.ts:121,248` (useCatalog, useTitleById) · `app/title/[id].tsx:73` (TitleDetailsScreen)

    Falhas de página podem virar arrays vazios em um catálogo marcado pronto. Falha de busca pode virar resultado local com aparência de sucesso. Em um link direto, uma falha de transporte pode ser armazenada como título ausente por 30 minutos. Um 503 ainda ativa uma flag global que bloqueia consultas subsequentes até nova carga do catálogo.

    **Estado atual** — A descrição acima registra o fluxo original. O catálogo principal agora usa PostgreSQL, e a aplicação distingue erros de carregamento e busca. Ainda é necessário distinguir um catálogo vazio de uma sincronização ausente ou incompleta por provedor. O resumo retorna a data mais recente entre os provedores, que pode ocultar outro ainda sem carga.

    **Como corrigir e verificar**

    1. Expor o estado e a data de sincronização por provedor e distinguir carga inicial, falha ou cobertura incompleta de um catálogo comprovadamente vazio.
    2. Em homologação, testar provedor sem sincronização, sincronização parcial e falha seguida de recuperação. Preservar os resultados disponíveis e oferecer uma nova tentativa quando apropriado.

30. [x] **AUD-030 · Separar “carregando” de “sem assinaturas”**

    **Design · Média**  
    **Local** — `app/subscriptions.tsx:29,97,145` (SubscriptionsScreen) · `hooks/useSubscriptions.ts:43,53` (useSubscriptions) · `services/repositories/subscriptionsRepo.ts:59` (fetchSubscriptions)

    A tela calcula totais e mostra o estado vazio sem esperar a hidratação. Se o servidor falhar no primeiro acesso, o hook também pode retornar lista vazia. O usuário pode ler gasto zero e tentar cadastrar a mesma assinatura.

    **Como corrigir e verificar**

    1. Expor estado de hidratação, origem local/remota e erro no hook. Mostrar totais e chamada para a primeira assinatura somente quando houver dados carregados ou vazio confirmado.
    2. Manter dados anteriores com indicação de atualização pendente. Oferecer nova tentativa quando faltar cache e testar carga fria lenta, conta realmente vazia e dispositivo offline.

31. [x] **AUD-031 · Persistir o estado de assistido independentemente do histórico**

    **Design · Média**  
    **Local** — `hooks/useRouletteFlow.ts` (`handleWatchWinner`, `handleMarkWinnerWatched`) · `hooks/useTitleDetailsController.ts` (`titleMarkedWatched`, `movieWatched`, `canRate`) · `hooks/useSeriesProgress.ts` (`useSeriesProgress`, `useReconcileLegacyRouletteWatched`) · `utils/watchedProgress.ts` (`isTitleMarkedWatched`, `applyTitleWatchedState`, `selectLegacyWatchedIdsToReconcile`) · `components/organisms/TitleDetails/MovieProgressSection.tsx` · `app/title/[id].tsx` · `app/my-list.tsx` · `hooks/useProfileSummary.ts`

    A roleta registra “assistiu” no histórico. Para o mesmo filme, o detalhe consulta o progresso e pode mostrar 0% enquanto já permite avaliar com base no histórico. Limpar o histórico pode mudar a interpretação do estado.

    **Concluído** — A roleta (`handleWatchWinner` e `handleMarkWinnerWatched`) e a tela de detalhes (`handleToggleMovieWatched`) agora compartilham `setTitleWatched` em `user_series_progress`, gravando/removendo o marcador de obra assistida (`{ '0': [1] }`) sem depender de `history` para `canRate`, `watchedTitleIds`, Minha Lista ou Perfil. `useReconcileLegacyRouletteWatched` migra uma única vez marcações legadas de `'assistiu'` sem ressuscitar itens já desmarcados, e séries marcadas pela roleta exibem `MovieProgressSection` para desmarcação nos detalhes. Testes em `__tests__/watchedProgress.test.mts` cobrem `applyTitleWatchedState`, `isTitleMarkedWatched`, `hasWatchedAnyPart` e `selectLegacyWatchedIdsToReconcile`.

    **Como corrigir e verificar**

    1. Usar a mesma operação de progresso na roleta e nos detalhes. Preservar o evento do histórico para consulta e definir, para séries, a diferença entre título visto e episódio visto.
    2. Reconciliar marcações legadas sem ressuscitar um estado desfeito. Verificar marcar e desmarcar pelos dois caminhos, abrir Minha Lista e limpar o histórico sem perder o progresso.

32. [ ] **AUD-032 · Tornar reenvios do histórico idempotentes**

    **Design · Média**  
    **Local** — `hooks/useDrawHistory.ts:101,150,203` (useDrawHistory) · `services/repositories/drawHistoryRepo.ts:69,103` (insertDrawHistoryEntry, updateDrawHistoryAction) · `utils/offlineStoreCore.ts:304` (createPendingListStore.flush)

    Há um ID local estável, mas o INSERT cria um novo registro no servidor a cada reenvio. Se a confirmação se perder, o mesmo sorteio pode aparecer duas vezes. Alterar a ação ignora o booleano de falha e a interface pode exibir um estado que não foi salvo.

    **Etapa concluída** — A migração do histórico já criou `client_event_id` e sua unicidade por usuário. O repositório ainda precisa enviá-lo e reutilizá-lo nos reenvios.

    **Como corrigir e verificar**

    1. Usar o identificador de evento já previsto no banco em cada tentativa, recuperando o ID remoto existente. Preservar registros antigos e migrar eventos ainda na fila.
    2. Persistir a última alteração de ação até sua confirmação. Simular perda de resposta após a gravação, reiniciar e reenviar. Verificar um único sorteio com a ação mais recente.

33. [x] **AUD-033 · Associar rótulos e mensagens de erro aos campos**

    **Design · Média**  
    **Local** — `components/atoms/AppInput.tsx` (`AppInput`) · `components/organisms/AuthStatusBanners.tsx` (`StatusFeedbackBanner`) · `components/organisms/SubscriptionEditorModal.tsx` (`SubscriptionEditorModal`) · `app/(auth)/login.tsx` · `app/(auth)/register.tsx` · `app/(auth)/reset-password.tsx`

    Rótulos e erros aparecem como textos irmãos. No login web, os inputs não têm associação explícita com os rótulos visíveis. Nos campos de preço e vencimento, exemplos numéricos não descrevem o propósito. O feedback dinâmico pode passar despercebido por quem usa leitor de tela.

    **Concluído** — `AppInput` e `SubscriptionEditorModal` geram IDs estáveis (`useId`), associam rótulos, sufixo/ajuda, mensagens de erro e `aria-invalid` via `aria-labelledby`/`aria-describedby` na web e `accessibilityLabel`/`accessibilityHint` no nativo (preservando overrides dos chamadores). Banners em `AuthStatusBanners`, `login.tsx`, `register.tsx` e `reset-password.tsx` anunciam erros e confirmações (`accessibilityRole="alert"` / `accessibilityLiveRegion`), e a validação foca o primeiro campo inválido ao enviar.

    **Como corrigir e verificar**

    1. Gerar IDs estáveis. Associar nome, ajuda, erro e estado inválido às entradas na web e fornecer rótulo e dica equivalentes no nativo. Preservar rótulos personalizados já fornecidos pelos chamadores.
    2. Ao enviar, focar o primeiro inválido e anunciar o erro uma vez. Verificar que o campo preenchido continua com nome compreensível e que a correção é anunciada.

34. [x] **AUD-034 · Corrigir contraste de estados, nota e indicador de foco**

    **Design · Média**  
    **Local** — `constants/themeColors.ts` (`lightColors`, `darkColors`) · `constants/theme.ts` · `components/organisms/DrawHistoryCard.tsx` (`getActionMeta`) · `components/organisms/PersonalRatingModal.tsx` (`AnimatedStarButton`, `PersonalRatingModal`) · `contexts/ThemeContext.tsx` · `app/+html.tsx` · `app/_layout.tsx`

    No tema claro, o texto pequeno “Salvou” tem contraste calculado de 2,33:1 (#E58C34 sobre #FFF2D8). O número grande da nota tem 1,84:1 sobre branco e o contorno de foco dourado, 1,93:1. [Critério de contraste de texto da W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

    **Concluído** — `DrawHistoryCard` passou a usar `savedActiveText` (`#9C5A14` sobre `#FFF2D8` no claro), `constants/themeColors.ts` adicionou tokens semânticos `ratingScoreText` e `focusRing` (`#9C5A14` no claro e `#F2AE30` no escuro) e ajustou `savedActiveIcon` (`#B86514` no claro), `PersonalRatingModal` adotou `ratingScoreText` para a nota e estrelas preenchidas, e `app/+html.tsx`, `app/_layout.tsx` e `ThemeContext.tsx` sincronizam `--nw-focus-ring` com `prefers-color-scheme` e o tema ativo. `__tests__/themeContrast.test.mts` valida os limiares WCAG (≥ 4,5:1 para textos e ≥ 3:1 para foco/ícones).

    **Como corrigir e verificar**

    1. Usar cor de texto semântica distinta da decoração. O token savedActiveText já oferece cerca de 4,87:1 para o selo. Escolher cores de nota e foco que funcionem sobre as superfícies de ambos os temas.
    2. Validar 4,5:1 para texto comum e 3:1 para texto grande e indicador nos fundos adjacentes. Percorrer login, avaliação e histórico com teclado.

35. [x] **AUD-035 · Adaptar modais a largura e altura reduzidas**

    **Design · Média**  
    **Local** — `components/organisms/PersonalRatingModal.tsx:133,211,429` (PersonalRatingModal) · `components/atoms/AnimatedModalShell.tsx:525,628` (AnimatedModalShell) · `components/organisms/RatingInfoSheet.tsx:40` (RatingInfoSheet) · `app.json:6` (expo.orientation)

    Cinco estrelas de 48 unidades, espaçamentos e bordas demandam cerca de 266 unidades, acima das aproximadamente 246 disponíveis no cartão a 320 de largura. O conteúdo também pode exceder a altura máxima sem rolagem. O app solicita retrato inclusive em telas que comportariam outra orientação.

    **Como corrigir e verificar**

    1. Calcular tamanhos e espaçamentos pela largura interna real mantendo alvos acionáveis. Permitir rolagem até todas as ações nos dois painéis, respeitando teclado, fonte ampliada e áreas seguras.
    2. Reavaliar o bloqueio de orientação após adaptar as telas. Validar 320 px, zoom de 200%, fonte grande, tablet e janela baixa. Confirmar que as cinco notas e as ações finais estão acessíveis.

36. [x] **AUD-036 · Anunciar a escolha correta nos filtros e estrelas**

    **Design · Média**  
    **Local** — `components/atoms/FilterChip.tsx:96` (FilterChip) · `components/organisms/PersonalRatingModal.tsx:67,216` (AnimatedStarButton) · `app/(tabs)/explore.tsx:158` (ExploreScreen) · `app/draw-history.tsx:77` (DrawHistoryScreen) · `components/organisms/SubscriptionEditorModal.tsx:236` (SubscriptionEditorModal)

    Algumas opções dependem apenas de cor. Outras declaram papel de rádio com estado selected. No seletor de nota, o preenchimento acumulado das estrelas também marca várias como selecionadas para a tecnologia assistiva.

    **Como corrigir e verificar**

    1. Distinguir seleção única de múltipla. Usar grupo de opções e checked para rádio, inclusive o dia do lembrete. Separar a aparência preenchida da estrela da opção efetivamente escolhida.
    2. Percorrer com teclado e leitor de tela. Com nota 3, confirmar que apenas “3 de 5” está marcada e que a mudança é anunciada.

37. [x] **AUD-037 · Alinhar o lembrete de cobrança à entrega disponível**

    **Design · Média**  
    **Local** — `components/organisms/SubscriptionEditorModal.tsx:217` (SubscriptionEditorModal) · `app/subscriptions.tsx:197` (SubscriptionsScreen) · `services/repositories/subscriptionsRepo.ts:92` (upsertSubscription)

    O controle promete aviso antes da cobrança. O código persiste renewal_alert e alert_days e mostra um selo, mas não existe agendador ou envio versionado.

    **Como corrigir e verificar**

    1. Para o comportamento atual, rotular a opção como preferência registrada e explicar o que o usuário pode consultar. Se a entrega de alertas fizer parte do produto, integrar o agendamento antes de exibir a promessa.
    2. Verificar se a interface corresponde ao comportamento em criação, pausa, alteração de dia e exclusão. Para entrega de notificações, cobrir recusa de permissão, fuso e meses mais curtos.

38. [x] **AUD-038 · Detectar reconexão enquanto o app permanece aberto**

    **Design · Média**  
    **Local** — `utils/networkConnectivity.ts` (`resolveNetworkOnlineStatus`, `subscribeNativeConnectivity`) · `hooks/useNetworkStatus.ts` (`useNetworkStatus`) · `services/queryClient.ts` (`onlineManager`)

    No nativo, o app consulta um endpoint de terceiros ao montar e ao voltar ao primeiro plano. Se a rede mudar enquanto a tela continua aberta, o aviso e ações dependentes podem permanecer desatualizados. A disponibilidade desse host também pode divergir da do Supabase.

    **Concluído** — Adicionado `expo-network` (`~57.0.3`) e criado `subscribeNativeConnectivity` em `utils/networkConnectivity.ts` assinando mudanças reais de conectividade do sistema (`addNetworkStateListener`, `getNetworkStateAsync` e retorno a `AppState` `'active'`) com deduplicação de transições, integrado diretamente ao `onlineManager` do React Query em `services/queryClient.ts` e ao `useNetworkStatus` em `hooks/useNetworkStatus.ts` (removendo a sonda HTTP de terceiros). Testes em `__tests__/networkConnectivity.test.mts` validam transições ao vivo e limpeza dos listeners.

    **Como corrigir e verificar**

    1. Assinar mudanças de conectividade do sistema no nativo e integrar o resultado ao onlineManager do React Query. Distinguir falta de rede de falha específica de um serviço.
    2. Desconectar e reconectar com a tela aberta. Conferir atualização do aviso e retomada das operações pendentes uma vez, sem exigir nova navegação.

39. [x] **AUD-039 · Preservar a regra de elegibilidade das avaliações no banco**

    **Segurança · Média**  
    **Local** — `hooks/useTitleDetailsController.ts:172` (canRate) · `supabase/migrations/20261123000000_create_user_title_ratings.sql:18` (políticas de user_title_ratings) · `supabase/migrations/20261126000000_add_title_rating_stats_and_indexes.sql:33` (manutenção de title_rating_stats)

    A interface exige que a pessoa tenha marcado alguma parte da obra como assistida. As políticas de escrita verificam o proprietário da linha e a nota está limitada a 0–5, mas o agregado incorpora votos sem conferir o registro de progresso exigido na interface.

    **Como corrigir e verificar**

    1. Definir uma regra compartilhada para títulos e progresso elegíveis, incluindo a transição do histórico legado. Aplicá-la no servidor ao criar ou alterar uma nota e preservar o direito do titular de remover sua avaliação.
    2. Testar estados com e sem progresso salvo, envio de progresso pendente antes do voto e remoção de nota. A marcação de assistido pelo usuário continua sendo autodeclarada.

40. [x] **AUD-040 · Evitar a perda silenciosa de operações na fila local**

    **Design · Média**  
    **Local** — `utils/offlineStoreCore.ts:66,162,259,276` (createVersionedStorage, createPendingOpsMapStore, createPendingListStore) · `hooks/useMyList.ts:194` (onMutate de useMyList)

    A camada durável captura falhas de gravação sem retorná-las e trata erros de leitura como dados ausentes. Em uma operação de leitura seguida de escrita, uma falha transitória pode substituir pendências anteriores por um conjunto incompleto. A tela não consegue distinguir uma alteração em memória de uma salva no dispositivo.

    **Como corrigir e verificar**

    1. Diferenciar chave ausente de erro de acesso. Interromper alterações à fila se a leitura anterior falhar e propagar um resultado de persistência ao chamador.
    2. Aguardar o registro durável antes de confirmar o modo offline. Testar adaptador com falha de leitura, quota excedida e reinício, verificando que a fila antiga permanece e que a tela oferece recuperação.

41. [ ] **AUD-041 · Atualizar padrões de glob na ferramenta de fingerprint**

    **Segurança · Média**  
    **Local** — `package-lock.json:1755` (minimatch de @expo/fingerprint) · `package.json:22` (SDK Expo)

    A cópia 10.2.6 usada para padrões de arquivos na geração de fingerprint está na faixa do aviso de consumo excessivo de recursos. A exposição depende dos padrões processados pelo build. [Aviso de minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249).

    **Como corrigir e verificar**

    1. Identificar a versão de @expo/fingerprint compatível com o SDK que resolve minimatch corrigido. Verificar especificamente a cópia aninhada com npm explain minimatch.
    2. Regenerar o lockfile e comparar fingerprints de um projeto inalterado. Executar o build e npm audit sem aceitar automaticamente o downgrade de Expo sugerido pela ferramenta.

42. [x] **AUD-042 · Tornar a gravação e a migração de sessão recuperáveis**

    **Segurança · Média**  
    **Local** — `services/secureStore.ts:145,157` (SupabaseSecureStorage.setItem) · `services/supabase.ts:153,164` (migrateLegacySupabaseSession)

    No nativo, as partes de uma nova sessão sobrescrevem as antigas antes de atualizar o contador. Uma interrupção pode deixar partes de duas versões sob o contador anterior. Em outra transição, a migração legada remove as credenciais no finally, mesmo quando a troca falha temporariamente por falta de rede.

    **Como corrigir e verificar**

    1. Gravar partes sob uma nova versão, conferir sua integridade e só então trocar o ponteiro da versão ativa. Apagar a geração anterior após a confirmação e manter leitura compatível com o formato existente.
    2. Na migração legada, remover os dados após confirmar persistência bem-sucedida, revogação definitiva ou saída explícita. Testar interrupção entre partes e migração iniciada offline, garantindo retomada ou pedido claro de login.

    **Verificação da Fase 2B.** Os testes interrompem a escrita de uma parte e a publicação do ponteiro, simulam uma parte corrompida e retomam a gravação. Também cobrem migração offline, confirmação por releitura e saída durante a migração.

43. [ ] **AUD-043 · Reconciliar marcações concorrentes de episódios**

    **Design · Média**  
    **Local** — `hooks/useSeriesProgress.ts:216,236,245` (mutação de useSeriesProgress) · `services/repositories/progressRepo.ts:89` (upsertSeriesProgress)

    Cada edição grava o mapa inteiro. O sequenciador identifica a operação mais recente para a flag local, mas não impõe essa ordem no banco. Respostas fora de ordem ou edições de episódios diferentes em dois dispositivos podem apagar uma marcação válida.

    **Como corrigir e verificar**

    1. Enviar a intenção por episódio ou temporada e aplicá-la atomicamente ao estado corrente. Se o esquema continuar usando o mapa inteiro, incluir versão esperada, recarregar e reaplicar a intenção quando houver conflito.
    2. Serializar o envio pendente por usuário e título. Testar dois episódios diferentes em aparelhos distintos e duas ações opostas no mesmo aparelho com respostas invertidas. Reabrir a tela e conferir o progresso persistido.

## Prioridade baixa

44. [ ] **AUD-044 · Remover a dependência vulnerável do túnel de desenvolvimento**

    **Segurança · Baixa**  
    **Local** — `package.json:7` (start:tunnel) · `package-lock.json:2010,12410` (@expo/ngrok, uuid)

    O túnel traz uuid 3.4.0. O aviso envolve versões v3/v5/v6 com buffer fornecido pelo chamador. O uso localizado no ngrok é uuid.v4(), e o alerta desaparece em npm audit --omit=dev. [Aviso de uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq).

    **Como corrigir e verificar**

    1. Verificar se há versão compatível do túnel sem a dependência afetada. Se o fluxo ainda for necessário e não houver versão corrigida, documentar o uso de v4 e acompanhar a atualização do provedor.
    2. Validar a conexão de desenvolvimento com start:tunnel após a troca e repetir a auditoria incluindo dependências de desenvolvimento.

45. [ ] **AUD-045 · Fixar as dependências das Edge Functions**

    **Segurança · Baixa**  
    **Local** — `supabase/functions/tmdb-proxy/index.ts:1` e `supabase/functions/sync-catalog/index.ts:1` (imports de createClient)

    As duas funções usam npm:@supabase/supabase-js@2 sem arquivo de lock Deno versionado. O lock do cliente Expo não fixa a árvore executada pelas funções com a chave administrativa.

    **Como corrigir e verificar**

    1. Fixar versões compatíveis das dependências das duas funções, gerar o lock para o ambiente Deno do deploy e verificar a resolução congelada no pipeline.
    2. Implantar em homologação e validar leitura, gravação e expiração do cache, além da sincronização do catálogo. Revisar as atualizações junto aos avisos de segurança.

46. [ ] **AUD-046 · Proteger arquivos de ambiente e o segredo de artwork**

    **Segurança · Baixa**  
    **Local** — `scripts/fetch-tmdb-artwork.mts:22` (KEY) · `.gitignore:33` (regras de ambiente) · `.env.example:3` (TMDB_API_KEY)

    O script de manutenção sugere usar o prefixo EXPO_PUBLIC_ para uma chave do TMDB. A regra de exclusão do Git também deixa passar nomes como .env.staging. A busca por padrões no código e no histórico não identificou chave privada literal confirmada.

    **Como corrigir e verificar**

    1. Remover o alias EXPO_PUBLIC_TMDB_API_KEY e ajustar a mensagem do script para TMDB_API_KEY. Cobrir .env.* no Git, mantendo exceção explícita para .env.example e eventuais modelos inofensivos.
    2. Validar os nomes de arquivo com git check-ignore e testar o script com configuração exclusivamente local. Conferir os artefatos do cliente sem imprimir segredos.

47. [x] **AUD-047 · Dimensionar o logotipo para o tamanho exibido**

    **Otimização · Baixa**  
    **Local** — `components/atoms/NextWatchLogo.tsx` (`LOGO_SOURCE`, `NextWatchLogo`) · `components/organisms/AuthBrandHeader.tsx` (`AuthBrandHeader`) · `assets/images/nextwatch-logo-sm.png` (variante 168×168) · `assets/images/nextwatch-logo.png` (original preservado)

    A tela de entrada usa um PNG de 1024 × 1024 e 715.235 bytes para um logotipo de 42 unidades. O mesmo componente aparece com 36–38 unidades em outras telas.

    **Concluído** — Gerada a variante `assets/images/nextwatch-logo-sm.png` (168 × 168, **23.379 bytes**, redução de ~96,7%, suficiente para densidade 4× em 42px) e referenciada em `NextWatchLogo`, mantendo `assets/images/nextwatch-logo.png` (1024 × 1024, 715.235 bytes) intacto. A exportação web confirma que apenas a variante otimizada de 23.379 bytes é empacotada.

    **Como corrigir e verificar**

    1. Gerar variante transparente otimizada com resolução suficiente para a maior densidade suportada, referenciá-la no componente e preservar o original para usos maiores.
    2. Comparar tamanho efetivamente transferido no login em cache frio e nitidez em fundos claro e escuro.

48. [x] **AUD-048 · Calcular a relevância de busca uma vez por título**

    **Otimização · Baixa**  
    **Local** — `hooks/useExploreCatalog.ts:151,220` (useExploreCatalog) · `utils/catalogSearch.ts:43,156,223` (prepareSearchQuery, getSearchRelevanceScoreForPreparedQuery, filterAndRankTitlesBySearch)

    Ao digitar, o filtro normaliza o termo e os metadados por título. O ranking repete a pontuação para os títulos aprovados. O custo cresce com a coleção já carregada.

    **Concluído** — A consulta prepara tokens uma única vez, o índice normalizado de cada `MediaTitle` fica em `WeakMap` com validação dos campos e `useExploreCatalog` calcula a pontuação uma única vez por título para filtrar e ordenar por relevância. Testes cobrem acentuação, `originalTitle`, gêneros, serviços, desempate e invalidação de campos alterados.

    **Como corrigir e verificar**

    1. Preparar tokens uma vez por consulta, reaproveitar campos normalizados enquanto o título não mudar e usar o mesmo score para filtrar e ordenar.
    2. Comparar o custo por tecla numa coleção grande e verificar acentuação, nomes originais, gêneros e critérios de desempate.

49. [x] **AUD-049 · Ordenar “Mais populares” por popularidade real**

    **Design · Baixa**  
    **Local** — `utils/exploreSort.ts` (`sortExploreTitles`) · `hooks/useExploreCatalog.ts` (`EXPLORE_SORT_OPTIONS`, `useExploreCatalog`) · `app/(tabs)/explore.tsx` (`ExploreScreen`)

    Sem termo de busca a opção padrão mantém a ordem de inserção. Como as páginas são embaralhadas ou chegam em paralelo, a posição pode refletir a ordem da rede.

    **Concluído** — `sortExploreTitles` ordena "Mais populares" de forma decrescente por `popularity` (tratando valores ausentes/inválidos abaixo dos válidos) com desempate determinístico por média, votos, título e `id`, preservando o sorteio aleatório na roleta. Na busca textual com ordenação padrão, `app/(tabs)/explore.tsx` indica explicitamente "Ordenado por relevância". Testes em `__tests__/exploreSort.test.mts` validam resultados idênticos mesmo quando páginas chegam em ordem inversa.

    **Como corrigir e verificar**

    1. Aplicar ordenação decrescente por popularity com tratamento para dados ausentes e desempate estável. Na busca textual, indicar quando a ordem exibida é por relevância.
    2. Usar as mesmas páginas em ordem de chegada inversa e verificar resultado idêntico. Preservar o sorteio aleatório na roleta.

50. [x] **AUD-050 · Respeitar movimento reduzido e expor a hierarquia de títulos**

    **Design · Baixa**  
    **Local** — `components/atoms/FadeInBlock.tsx:28` (FadeInBlock) · `components/organisms/ScreenHeader.tsx:53` (ScreenHeader) · `components/atoms/AppText.tsx:37` (AppText)

    Ao voltar à tela o bloco volta a ficar invisível e anima mesmo com redução de movimento ativa. Os títulos recebem estilo visual sem semântica equivalente para navegação por cabeçalhos.

    **Como corrigir e verificar**

    1. Consultar a preferência de movimento e iniciar no estado visual final quando ativa, inclusive ao retomar foco.
    2. Marcar os títulos efetivos com semântica de cabeçalho e nível apropriado na web. Testar troca de abas com movimento reduzido e navegação por cabeçalhos no leitor.

51. [x] **AUD-051 · Identificar os streamings enquanto os logos carregam**

    **Design · Baixa**  
    **Local** — `components/atoms/ServiceLogo.tsx` (`ServiceLogo`) · `app/(auth)/login.tsx:155` (`LoginScreen`)

    Na captura inicial do login a 320 px, os cinco espaços de plataformas estavam vazios. O componente já tem um símbolo local, mas só o mostra se faltar URL ou a imagem falhar. Durante a espera, o cartão não identifica os serviços.

    **Concluído** — `ServiceLogo` renderiza o fundo colorido com o símbolo/iniciais do provedor desde o primeiro quadro, sobrepõe a imagem apenas após `onLoad` (`opacity: 0` enquanto carrega) e mantém o fallback visível em caso de erro, consolidando o nome acessível uma única vez no contêiner externo (`accessibilityRole="image"`).

    **Como corrigir e verificar**

    1. Exibir símbolo ou iniciais desde o primeiro quadro e sobrepor a imagem após carregamento bem-sucedido. Manter o nome acessível uma única vez.
    2. Simular imagem lenta e falha de imagem. Verificar que o serviço é identificável durante a espera e depois do erro.
