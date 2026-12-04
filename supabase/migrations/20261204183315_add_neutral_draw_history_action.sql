alter table public.user_draw_history
  drop constraint user_draw_history_acao_check,
  add constraint user_draw_history_acao_check
    check (acao in ('assistiu', 'salvou', 'sorteou outro', 'ignorou', 'sem ação'));
