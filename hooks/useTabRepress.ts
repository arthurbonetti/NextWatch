import { useNavigation } from 'expo-router';
import type { BottomTabNavigationProp } from 'expo-router/js-tabs';
import type { ParamListBase } from 'expo-router/react-navigation';
import { useEffect, useRef } from 'react';

/**
 * Executa uma ação (ex.: rolar para o topo e atualizar dados)
 * apenas quando o usuário toca no botão da aba já selecionada.
 */
export function useTabRepress(onRepress: () => void) {
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  const onRepressRef = useRef(onRepress);

  useEffect(() => {
    onRepressRef.current = onRepress;
  }, [onRepress]);

  useEffect(() => {
    return navigation.addListener('tabPress', (event) => {
      if (!navigation.isFocused() || event.defaultPrevented) return;
      onRepressRef.current();
    });
  }, [navigation]);
}
