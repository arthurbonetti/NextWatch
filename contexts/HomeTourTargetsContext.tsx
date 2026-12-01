import { createContext, PropsWithChildren, RefObject, useContext, useMemo, useRef } from 'react';
import type { View } from 'react-native';

type HomeTourTargetsContextValue = {
  tabBarDockRef: RefObject<View | null>;
};

const FALLBACK_TAB_BAR_REF: RefObject<View | null> = { current: null };

const HomeTourTargetsContext = createContext<HomeTourTargetsContextValue | null>(null);

/**
 * Compartilha referências de layout persistentes da área de abas (como a FloatingTabBar)
 * para que o tour guiado da Home meça e destaque elementos fora do ScrollView.
 */
export function HomeTourTargetsProvider({ children }: PropsWithChildren) {
  const tabBarDockRef = useRef<View | null>(null);
  const value = useMemo<HomeTourTargetsContextValue>(() => ({ tabBarDockRef }), []);

  return (
    <HomeTourTargetsContext.Provider value={value}>{children}</HomeTourTargetsContext.Provider>
  );
}

/**
 * Acessa as referências compartilhadas de alvos do tour guiado na barra de abas.
 */
export function useHomeTourTargets(): HomeTourTargetsContextValue {
  const context = useContext(HomeTourTargetsContext);
  if (!context) {
    return { tabBarDockRef: FALLBACK_TAB_BAR_REF };
  }
  return context;
}
