import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { TestContext } from 'node:test';
import { setTimeout } from 'node:timers/promises';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { act as reactAct, createElement, type ComponentType, type PropsWithChildren } from 'react';
import { createRoot } from 'react-dom/client';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);

export async function act(work: () => void | Promise<void>) {
  await reactAct(async () => { await work(); });
}

export function registerHookMocks(modules: Record<string, Record<string, unknown>>) {
  const key = Symbol.for('nextwatch.hook-test-mocks');
  Reflect.set(globalThis, key, modules);
  return registerHooks({
    resolve(specifier, context, next) {
      if (Object.hasOwn(modules, specifier)) {
        const source = Object.keys(modules[specifier]).map((name, index) =>
          `const value${index} = globalThis[Symbol.for(${JSON.stringify(Symbol.keyFor(key))})][${JSON.stringify(specifier)}][${JSON.stringify(name)}]; export { value${index} as ${name} };`
        ).join('\n');
        return next('data:text/javascript,' + encodeURIComponent(source), context);
      }
      const base = specifier.startsWith('@/')
        ? new URL(specifier.slice(2), root)
        : specifier.startsWith('.') && context.parentURL?.startsWith(root.href)
          && !context.parentURL.includes('/node_modules/')
          ? new URL(specifier, context.parentURL)
          : null;
      if (base && !existsSync(base)) {
        for (const extension of ['.ts', '.tsx']) {
          const candidate = new URL(base.href + extension);
          if (existsSync(candidate)) return next(candidate.href, context);
        }
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(root.href) || !url.endsWith('.tsx')) return next(url, context);
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      });
      return { format: 'module', shortCircuit: true, source: outputText };
    },
  });
}

export function memoryStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => { entries.set(key, value); },
    removeItem: async (key: string) => { entries.delete(key); },
    getAllKeys: async () => [...entries.keys()],
    multiRemove: async (keys: string[]) => { keys.forEach((key) => entries.delete(key)); },
  };
}

export function hookHarness(t: TestContext) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://nextwatch.test', pretendToBeVisual: true });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previousGlobals = Object.entries(globals).map(([key, value]) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    return [key, previous] as const;
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  const container = dom.window.document.getElementById('root')!;
  let reactRoot = createRoot(container);
  t.after(async () => {
    await act(() => reactRoot.unmount());
    client.clear();
    dom.window.close();
    for (const [key, previous] of previousGlobals) {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  return {
    client,
    sessionStorage: dom.window.sessionStorage,
    async mount<T>(useHook: () => T, Provider?: ComponentType<PropsWithChildren>) {
      let current: T;
      function Probe() {
        current = useHook();
        return null;
      }
      const render = () => act(() => {
        const probe = createElement(Probe);
        reactRoot.render(createElement(QueryClientProvider, { client },
          Provider ? createElement(Provider, null, probe) : probe));
      });
      await render();
      return {
        get current() { return current; },
        render,
        async remount() {
          await act(() => reactRoot.unmount());
          client.clear();
          reactRoot = createRoot(container);
          await render();
        },
      };
    },
  };
}

export async function waitFor(check: () => void) {
  const deadline = Date.now() + 2000;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await act(async () => { await setTimeout(10); });
    }
  }
}
