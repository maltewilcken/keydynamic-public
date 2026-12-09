/**
 * <preview-pane> — shows a page in an iframe and updates it in place.
 *
 * Knows nothing about Keystatic or Astro. Its only assumption: the page has a
 * main element (`main-selector`, default "main") whose content changes.
 *
 *   pane.load(url)                navigate (resets scroll)
 *   pane.refresh()                re-fetch url, swap <main> in place
 *   pane.refreshUntilChanged()    same, retrying while the server still serves
 *                                 the pre-save render (use after a save)
 *   pane.showHtml(html)           swap in <main> from given HTML (e.g. a draft)
 *   pane.url / pane.isDraft / pane.frame
 *   event "draftchange"           detail: { draft: boolean }
 *
 * refresh* resolve to 'updated' | 'unchanged' | 'stale' | 'reloaded' | 'none'
 * ('stale' = the server still serves the old render, or not-OK such as a 404).
 * Cross-origin pages, missing <main> or changed styles fall back to reloading
 * the iframe (scroll position kept).
 */
export class PreviewPane extends HTMLElement {
  /** Attributes ignored when comparing <main> (Astro's dev toolbar strips these from the live DOM). */
  ignoreAttributes = /\sdata-astro-source-(?:file|loc)="[^"]*"/g;
  /** Backoff for refreshUntilChanged(). */
  retryMs = [100, 200, 400, 800, 1500];
  /** Longest wait for new images to load before swapping anyway. */
  preloadMs = 2000;

  url = null;
  isDraft = false;
  #serverMain = null; // comparable <main> of the last page the server delivered
  #restoreScroll = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display: flex; min-width: 0; min-height: 0; background: var(--preview-bg, Canvas); }
        iframe { flex: 1; width: 100%; height: 100%; border: 0; background: transparent; }
      </style>
      <iframe title="Preview" src="about:blank"></iframe>`;
    this.frame = root.querySelector('iframe');
    this.frame.addEventListener('load', () => this.#onLoad());
  }

  get mainSelector() { return this.getAttribute('main-selector') || 'main'; }

  load(url, { keepScroll = false } = {}) {
    this.#restoreScroll = keepScroll ? this.#scrollY() : null;
    this.url = url;
    if (!url) { this.frame.src = 'about:blank'; return; }
    if (this.frame.src === url) {
      try { this.frame.contentWindow.location.reload(); return; } catch {}
    }
    this.frame.src = url;
  }

  async refresh(url = this.url, { stale = null } = {}) {
    if (!url) return 'none';
    if (!isSameOrigin(url)) { this.load(url, { keepScroll: true }); return 'reloaded'; }
    try {
      const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
      // Not there (yet) — e.g. a brand-new entry the server hasn't picked up.
      if (!res.ok) return 'stale';
      const next = parse(await res.text());
      const nextMain = next.querySelector(this.mainSelector);
      const doc = this.#doc();
      const samePage = doc && doc.location.pathname === new URL(url, location.href).pathname;
      if (!nextMain || !samePage || styleSignature(next) !== styleSignature(doc)) {
        this.load(url, { keepScroll: !!samePage });
        return 'reloaded';
      }
      this.url = url;
      const nextCmp = this.#comparable(nextMain.innerHTML);
      if (stale != null && nextCmp === stale) return 'stale';
      this.#serverMain = nextCmp;
      await this.#preloadNewImages(nextMain); // no blank flash while new image URLs load
      const changed = this.#swap(next);
      this.#setDraft(false);
      this.#retryBrokenImages(); // e.g. an image that 404'd before its file was saved
      return changed ? 'updated' : 'unchanged';
    } catch (err) {
      console.warn('[preview-pane] refresh failed, reloading', err);
      this.load(url, { keepScroll: true });
      return 'reloaded';
    }
  }

  async refreshUntilChanged(url = this.url) {
    const stale = this.#serverMain;
    let result = 'none';
    for (let i = 0; i <= this.retryMs.length; i++) {
      result = await this.refresh(url, { stale });
      const retry = result === 'stale' || (stale == null && result === 'unchanged');
      if (!retry) return result;
      if (i < this.retryMs.length) await sleep(this.retryMs[i]);
    }
    return result;
  }

  /** Show <main> from the given HTML (not from the server URL). Returns false if not possible. */
  showHtml(html, { draft = true } = {}) {
    if (!this.#doc()) return false;
    const next = parse(html);
    if (!next.querySelector(this.mainSelector)) return false;
    this.#swap(next);
    this.#setDraft(draft);
    return true;
  }

  // ── internals ──

  #doc() {
    try {
      const doc = this.frame.contentDocument;
      return doc && doc.querySelector(this.mainSelector) ? doc : null;
    } catch { return null; } // cross-origin
  }

  #scrollY() { try { return this.frame.contentWindow.scrollY; } catch { return 0; } }

  #comparable(html) { return html.replace(this.ignoreAttributes, ''); }

  /** Replace <main> (and title) with those from `next`, keeping scroll. Returns whether it changed. */
  #swap(next) {
    const doc = this.#doc();
    const cur = doc && doc.querySelector(this.mainSelector);
    const nextMain = next.querySelector(this.mainSelector);
    if (!cur || !nextMain) return false;
    if (this.#comparable(cur.innerHTML) === this.#comparable(nextMain.innerHTML)) return false;
    const y = this.#scrollY();
    cur.innerHTML = nextMain.innerHTML;
    if (next.title) doc.title = next.title;
    this.frame.contentWindow.scrollTo(0, y);
    return true;
  }

  /** Load images that aren't on screen yet before swapping them in (max preloadMs). */
  async #preloadNewImages(nextMain) {
    const shown = new Set(
      [...(this.#doc()?.querySelector(this.mainSelector)?.querySelectorAll('img') ?? [])].map((i) => i.src),
    );
    const pending = [...nextMain.querySelectorAll('img[src]')]
      .map((img) => new URL(img.getAttribute('src'), this.frame.contentWindow.location.href).href)
      .filter((src) => !shown.has(src))
      .map((src) => new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = resolve;
        img.src = src;
      }));
    if (pending.length) await Promise.race([Promise.all(pending), sleep(this.preloadMs)]);
  }

  #retryBrokenImages() {
    const main = this.#doc()?.querySelector(this.mainSelector);
    for (const img of main?.querySelectorAll('img') ?? []) {
      if (img.complete && img.naturalWidth === 0 && img.src && !img.src.startsWith('blob:')) {
        const src = img.src;
        img.removeAttribute('src');
        img.src = src;
      }
    }
  }

  #setDraft(draft) {
    if (draft === this.isDraft) return;
    this.isDraft = draft;
    this.dispatchEvent(new CustomEvent('draftchange', { detail: { draft } }));
  }

  #onLoad() {
    // A fresh load always shows what the server has.
    this.#setDraft(false);
    const main = this.#doc()?.querySelector(this.mainSelector);
    this.#serverMain = main ? this.#comparable(main.innerHTML) : null;
    if (this.#restoreScroll != null) {
      try { this.frame.contentWindow.scrollTo(0, this.#restoreScroll); } catch {}
      this.#restoreScroll = null;
    }
  }
}

function parse(html) { return new DOMParser().parseFromString(html, 'text/html'); }
function isSameOrigin(url) { return new URL(url, location.href).origin === location.origin; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Signature of <head> styles; if they differ, swapping <main> isn't enough. */
function styleSignature(doc) {
  return [...doc.querySelectorAll('head link[rel="stylesheet"], head style')]
    .map((el) => el.getAttribute('href') || el.textContent.length + ':' + el.textContent.slice(0, 200))
    .join('|');
}

customElements.define('preview-pane', PreviewPane);
