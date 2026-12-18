import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIsMobileViewport, MOBILE_VIEWPORT_QUERY } from './useIsMobileViewport';

/** Replaces `window.matchMedia` with a stub whose match state can change at will. */
function mockMatchMedia(initialMatches: boolean) {
  let changeHandler: ((event: MediaQueryListEvent) => void) | null = null;
  const mql = {
    matches: initialMatches,
    media: MOBILE_VIEWPORT_QUERY,
    onchange: null,
    addEventListener: vi.fn((event: string, handler: (event: MediaQueryListEvent) => void) => {
      if (event === 'change') {
        changeHandler = handler;
      }
    }),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue(mql),
  });

  return {
    mql,
    fireChange: (matches: boolean) => {
      mql.matches = matches;
      changeHandler?.({ matches } as MediaQueryListEvent);
    },
  };
}

describe('useIsMobileViewport', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('reports true when the viewport already matches the mobile breakpoint', () => {
    mockMatchMedia(true);

    const { result } = renderHook(() => useIsMobileViewport());

    expect(result.current).toBe(true);
  });

  it('reports false on a desktop-width viewport', () => {
    mockMatchMedia(false);

    const { result } = renderHook(() => useIsMobileViewport());

    expect(result.current).toBe(false);
  });

  it('updates when the media query match changes, e.g. on resize or rotation', () => {
    const { fireChange } = mockMatchMedia(false);
    const { result } = renderHook(() => useIsMobileViewport());

    expect(result.current).toBe(false);

    act(() => {
      fireChange(true);
    });

    expect(result.current).toBe(true);
  });

  it('removes its change listener on unmount', () => {
    const { mql } = mockMatchMedia(false);
    const { unmount } = renderHook(() => useIsMobileViewport());

    unmount();

    expect(mql.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
