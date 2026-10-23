/**
 * jsdom (via Vitest) lacks a few browser APIs the editor relies on. Polyfill the
 * minimum needed so component tests can dispatch pointer events and read the
 * store without throwing. Real drag math and localStorage persistence are
 * exercised by the Task 9 Playwright e2e against a real browser.
 */

// Node 22+ defines a global `localStorage` getter that throws/returns undefined
// unless run with --localstorage-file. It shadows both the bare `localStorage`
// identifier and `window.localStorage` inside jsdom, even though jsdom ships its
// own working implementation. Replace it with an in-memory stub so tests that
// touch `localStorage` directly (and the store's own persistence) work.
const memory = new Map<string, string>()
const localStorageStub: Storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, value),
  removeItem: (key) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index) => Array.from(memory.keys())[index] ?? null,
  get length() {
    return memory.size
  },
}
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageStub,
  configurable: true,
  writable: true,
})

// jsdom implements PointerEvent but not pointer capture.
if (typeof Element.prototype.setPointerCapture !== 'function') {
  Element.prototype.setPointerCapture = function () {}
  Element.prototype.releasePointerCapture = function () {}
  Element.prototype.hasPointerCapture = function () {
    return false
  }
}

// jsdom has no layout engine, so SVGSVGElement.getScreenCTM() isn't implemented.
// An identity matrix keeps eventToField() from throwing; it can't produce
// meaningful field coordinates without real layout, which is why drag math
// itself isn't asserted at this layer (see Editor.test.tsx).
if (typeof SVGSVGElement.prototype.getScreenCTM !== 'function') {
  SVGSVGElement.prototype.getScreenCTM = function (): DOMMatrix {
    const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 } as DOMMatrix
    Object.defineProperty(identity, 'inverse', { value: () => identity })
    return identity
  }
}
