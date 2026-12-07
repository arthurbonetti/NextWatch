import {
  createContext,
  PropsWithChildren,
  ReactNode,
  RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, BackHandler, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

type FocusTarget = View | Text;
export type ModalFocusRef = RefObject<FocusTarget | null>;

type ModalPortalProps = {
  children: ReactNode;
  dialogLabel: string;
  interactive?: boolean;
  onBackPress?: () => void;
  initialFocusRef?: ModalFocusRef;
  returnFocusRef?: ModalFocusRef;
};

type PortalEntry = Omit<ModalPortalProps, 'children'> & {
  id: string;
  node: ReactNode;
  previousFocus?: HTMLElement;
};

type PortalActions = {
  upsert: (entry: PortalEntry) => void;
  remove: (id: string) => void;
};

const PortalActionsContext = createContext<PortalActions | null>(null);
const isWeb = Platform.OS === 'web';

const focusableSelector = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

function getTabStops(layer: HTMLElement) {
  return Array.from(layer.querySelectorAll<HTMLElement>(focusableSelector)).filter((element) =>
    element.tabIndex >= 0 &&
    !element.matches(':disabled') &&
    !element.closest('[aria-disabled="true"], [aria-hidden="true"], [inert]') &&
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible',
  );
}

/**
 * Renderiza modais na mesma árvore de UI do app, sem abrir uma janela nativa separada.
 */
export function ModalPortalProvider({ children }: PropsWithChildren) {
  const [entries, setEntries] = useState<PortalEntry[]>([]);
  const backgroundRef = useRef<View>(null);

  const upsert = useCallback((entry: PortalEntry) => {
    setEntries((prev) => {
      const index = prev.findIndex(({ id }) => id === entry.id);
      if (index === -1) return [...prev, entry];

      const current = prev[index]!;
      if (
        current.node === entry.node &&
        current.dialogLabel === entry.dialogLabel &&
        current.interactive === entry.interactive &&
        current.onBackPress === entry.onBackPress &&
        current.initialFocusRef === entry.initialFocusRef &&
        current.returnFocusRef === entry.returnFocusRef
      ) {
        return prev;
      }

      const next = prev.slice();
      next[index] = { ...entry, previousFocus: current.previousFocus };
      return next;
    });
  }, []);

  const remove = useCallback((id: string) => {
    setEntries((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const actions = useMemo<PortalActions>(() => ({ upsert, remove }), [remove, upsert]);
  const modalOpen = entries.some((entry) => entry.interactive !== false);

  return (
    <PortalActionsContext.Provider value={actions}>
      <View
        ref={backgroundRef}
        style={[styles.root, modalOpen && { pointerEvents: 'none' }]}
        accessibilityElementsHidden={!isWeb && modalOpen}
        importantForAccessibility={!isWeb && modalOpen ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      <ModalPortalHost entries={entries} backgroundRef={backgroundRef} />
    </PortalActionsContext.Provider>
  );
}

function ModalPortalHost({
  entries,
  backgroundRef,
}: {
  entries: PortalEntry[];
  backgroundRef: RefObject<View | null>;
}) {
  const hostRef = useRef<View>(null);
  const previousEntriesRef = useRef<PortalEntry[]>([]);
  const activeEntry = [...entries].reverse().find((entry) => entry.interactive !== false);
  const activeId = activeEntry?.id;
  const activeOnBackPress = activeEntry?.onBackPress;

  useLayoutEffect(() => {
    const previousEntries = previousEntriesRef.current;
    const previousActiveId = [...previousEntries].reverse().find((entry) => entry.interactive !== false)?.id;
    previousEntriesRef.current = entries;

    if (isWeb) {
      const background = backgroundRef.current as unknown as HTMLElement | null;
      const host = hostRef.current as unknown as HTMLElement | null;
      const activeIndex = activeId ? entries.findIndex(({ id }) => id === activeId) : -1;
      const activeLayer = activeIndex >= 0 ? (host?.children[activeIndex] as HTMLElement | null | undefined) : null;
      if (background) background.inert = Boolean(activeLayer);
      if (host) {
        for (const layer of Array.from(host.children) as HTMLElement[]) {
          layer.inert = layer !== activeLayer;
        }
      }

      if (activeId === previousActiveId && (!activeLayer || activeLayer.contains(document.activeElement))) return;

      for (const entry of previousEntries.slice().reverse()) {
        if (entries.some(({ id, interactive }) => id === entry.id && interactive !== false)) continue;
        const target = (entry.returnFocusRef?.current as unknown as HTMLElement | null) ?? entry.previousFocus;
        if (target?.isConnected && (activeLayer ?? background)?.contains(target)) {
          target.focus({ preventScroll: true });
          if (target === document.activeElement) return;
        }
      }

      if (activeLayer) {
        const stops = getTabStops(activeLayer);
        const target = (activeEntry?.initialFocusRef?.current as unknown as HTMLElement | null)
          ?? stops.find((stop) => stop.matches('input, [aria-checked="true"]'))
          ?? stops[0]
          ?? activeLayer;
        target.focus({ preventScroll: true });
        if (!activeLayer.contains(document.activeElement)) activeLayer.focus({ preventScroll: true });
      }
      return;
    }

    if (activeId === previousActiveId) return;
    const previousActive = [...previousEntries].reverse().find((entry) => entry.interactive !== false);
    const closedActive = previousActive && !entries.some(({ id, interactive }) => id === previousActive.id && interactive !== false);
    const target = (closedActive ? previousActive.returnFocusRef?.current : null)
      ?? activeEntry?.initialFocusRef?.current;
    if (target) AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
  }, [activeEntry, activeId, backgroundRef, entries]);

  useEffect(() => {
    if (!activeId) return;

    if (isWeb) {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.defaultPrevented) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          activeOnBackPress?.();
          return;
        }
        if (event.key !== 'Tab') return;

        const host = hostRef.current as unknown as HTMLElement | null;
        const activeIndex = entries.findIndex(({ id }) => id === activeId);
        const layer = activeIndex >= 0 ? (host?.children[activeIndex] as HTMLElement | null) : null;
        if (!layer) return;

        const stops = getTabStops(layer);
        const orderedStops = event.shiftKey ? stops.reverse() : stops;
        const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
        const current = document.activeElement;
        const next = current && layer.contains(current)
          ? orderedStops.find((stop) => current.compareDocumentPosition(stop) & direction)
          : undefined;

        event.preventDefault();
        (next ?? orderedStops[0] ?? layer).focus();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      activeOnBackPress?.();
      return true;
    });
    return () => subscription.remove();
  }, [activeId, activeOnBackPress, entries]);

  if (entries.length === 0) return null;

  return (
    <View ref={hostRef} style={styles.host}>
      {entries.map((entry) => {
        const active = entry.id === activeId;
        return (
          <View
            key={entry.id}
            style={[styles.entryLayer, { pointerEvents: active ? 'box-none' : 'none' }]}
            role="dialog"
            accessibilityLabel={entry.dialogLabel}
            aria-modal={isWeb && active ? true : undefined}
            tabIndex={isWeb ? -1 : undefined}
            accessibilityViewIsModal={active}
            accessibilityElementsHidden={!isWeb && !active}
            importantForAccessibility={!isWeb && !active ? 'no-hide-descendants' : 'auto'}
            onAccessibilityEscape={active ? entry.onBackPress : undefined}>
            {entry.node}
          </View>
        );
      })}
    </View>
  );
}

export function ModalPortal({
  children,
  dialogLabel,
  interactive = true,
  onBackPress,
  initialFocusRef,
  returnFocusRef,
}: ModalPortalProps) {
  const actions = useContext(PortalActionsContext);
  const portalId = useId();

  useEffect(() => {
    if (!actions) return;
    const activeElement = isWeb ? document.activeElement : null;
    actions.upsert({
      id: portalId,
      node: children,
      dialogLabel,
      interactive,
      onBackPress,
      initialFocusRef,
      returnFocusRef,
      previousFocus: isWeb && activeElement instanceof HTMLElement ? activeElement : undefined,
    });
  }, [actions, children, dialogLabel, initialFocusRef, interactive, onBackPress, portalId, returnFocusRef]);

  useEffect(() => {
    if (!actions) return;
    return () => actions.remove(portalId);
  }, [actions, portalId]);

  if (!actions) {
    return (
      <Modal
        visible
        transparent
        animationType="none"
        onRequestClose={onBackPress}
        statusBarTranslucent>
        <GestureHandlerRootView style={styles.root}>{children}</GestureHandlerRootView>
      </Modal>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  host: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    pointerEvents: 'box-none',
  },
  entryLayer: {
    ...StyleSheet.absoluteFill,
  },
});
