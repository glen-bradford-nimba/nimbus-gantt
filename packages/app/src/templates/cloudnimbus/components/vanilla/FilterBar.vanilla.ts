/**
 * FilterBar.vanilla.ts — vanilla DOM FilterBar slot. Ports v9's JSX
 * (cloudnimbusllc.com DeliveryTimelineV5.tsx lines ~1986-2148) so Salesforce
 * IIFE renders match the v9 look line-for-line.
 *
 * Layout order (mirrors v9):
 *   1. "View:" label
 *   2. 6 filter chips (Active / Proposal / Done / Real / Workstreams / Everything)
 *   3. "|"
 *   4. Search box (🔎 icon + input + × clear)
 *   5. "|"
 *   6. "Colors:" label
 *   7. Category chips (swatch + label + count), hidden when count = 0
 *   8. "|"
 *   9. Team pill + Nx capacity text
 *   10. Auto-Schedule button
 *   11. flex-1 fill
 *   12. Count label (items · scheduled · need dates)
 *   13. Reset changes link (only when pendingPatchCount > 0)
 */
import type { SlotProps, VanillaSlotInstance } from '../../../types';
import { CLOUD_NIMBUS_CATEGORIES, CLOUD_NIMBUS_POOL } from '../../defaults';
import {
  CLS_FILTERBAR, CLS_FILTERBAR_INNER, CLS_FILTERBAR_LABEL,
  CLS_FILTER_BTN_BASE,
  CLS_PILL_BTN_ACTIVE_BLUE, CLS_PILL_BTN_IDLE_BLUE,
  CLS_SEARCH_WRAP, CLS_SEARCH_ICON, CLS_SEARCH_INPUT, CLS_SEARCH_CLEAR,
  CLS_LEGEND_CHIP, CLS_LEGEND_SWATCH, CLS_LEGEND_TEXT,
  CLS_TEAM_PILL, CLS_CAPACITY_TEXT, CLS_AUTO_SCHED_BTN,
  CLS_COUNT_LABEL, CLS_RESET_LINK, CLS_SEP,
} from '../shared/classes';
import { el, clear } from '../shared/el';

function mkSep(): HTMLElement { const s = el('span', CLS_SEP + ' mx-1'); s.textContent = '|'; return s; }

export function FilterBarVanilla(initial: SlotProps): VanillaSlotInstance {
  const root = el('div', CLS_FILTERBAR);
  root.setAttribute('data-slot', 'FilterBar');
  const inner = el('div', CLS_FILTERBAR_INNER);
  root.appendChild(inner);

  // Persist the input element across re-renders so focus + caret don't jump
  // away while the user is typing (clear+rebuild would destroy it).
  const searchInput = el('input', CLS_SEARCH_INPUT) as HTMLInputElement;
  searchInput.setAttribute('data-testid', 'gantt-search-input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search T-NNNN, title, owner…';

  // Track focus via our own listeners. document.activeElement returns the
  // shadow host (not the input) inside Salesforce's Locker/LWS shadow DOM,
  // so the activeElement identity check always failed there — producing the
  // "one char at a time" symptom. Own-listener state works on every surface.
  let searchInputFocused = false;
  searchInput.addEventListener('focus', () => { searchInputFocused = true; });
  searchInput.addEventListener('blur',  () => { searchInputFocused = false; });

  // 0.204.0 — the LIVE fix for the one-char-only search on Salesforce
  // (repro 6/11: typing "CF 2.0" on a production org kept only "C").
  // Root cause was the per-keystroke dispatch: every char fired SET_SEARCH →
  // full slot re-render → clear(inner) detaches the input mid-typing, and
  // under LWS the synchronous focus() restore after re-append is silently
  // swallowed — so the second keystroke lands nowhere. Two-part fix:
  //  (a) DEBOUNCE the dispatch (180ms) so typing never re-renders between
  //      keystrokes — the input element simply keeps the chars; and
  //  (b) restore focus on a deferred tick as well as synchronously (below),
  //      so the post-debounce re-render hands focus back even where the
  //      sync call is dropped. The input is wired ONCE here — not re-keyed
  //      per render — `latestDispatch` carries the current dispatch ref.
  let latestDispatch: SlotProps['dispatch'] = initial.dispatch;
  let searchDebounce: ReturnType<typeof setTimeout> | null = null;
  let searchPending = false; // a typed value not yet dispatched
  searchInput.addEventListener('input', () => {
    searchPending = true;
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      searchPending = false;
      latestDispatch({ type: 'SET_SEARCH', q: searchInput.value });
    }, 180);
  });
  // Flush on blur so a click elsewhere applies the search — but DEFERRED a
  // tick (0.205.0): a synchronous flush re-rendered the whole bar between
  // the target's mousedown and mouseup, destroying the clicked element so
  // its click never fired (nastiest case: the × clear button — the pending
  // text got applied INSTEAD of cleared). One tick lets the click land on
  // the intact DOM first; the flush follows immediately after.
  searchInput.addEventListener('blur', () => {
    if (!searchPending) return;
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      if (!searchPending) return; // a focus+keystroke re-armed in between
      searchPending = false;
      latestDispatch({ type: 'SET_SEARCH', q: searchInput.value });
    }, 0);
  });

  function render(p: SlotProps) {
    // Preserve search-input focus across re-renders. clear(inner) detaches
    // every child, which drops DOM focus even though the input element is
    // held in closure. Save caret state before clear, restore after rebuild.
    const hadSearchFocus = searchInputFocused;
    const selStart = hadSearchFocus ? searchInput.selectionStart : null;
    const selEnd   = hadSearchFocus ? searchInput.selectionEnd   : null;

    clear(inner);
    const { config, state, dispatch, data } = p;

    /* 1. "View:" label */
    const viewLbl = el('span', CLS_FILTERBAR_LABEL);
    viewLbl.textContent = 'View:';
    inner.appendChild(viewLbl);

    /* 2. Filter chips */
    config.filters.forEach((f) => {
      const on = state.filter === f.id;
      const cls = CLS_FILTER_BTN_BASE + ' ' + (on ? CLS_PILL_BTN_ACTIVE_BLUE : CLS_PILL_BTN_IDLE_BLUE);
      const b = el('button', cls);
      b.textContent = f.label;
      b.addEventListener('click', () => dispatch({ type: 'SET_FILTER', id: f.id }));
      inner.appendChild(b);
    });
    inner.appendChild(mkSep());

    /* 4. Search box */
    const sw = el('div', CLS_SEARCH_WRAP);
    const icon = el('span', CLS_SEARCH_ICON);
    icon.textContent = '🔎';
    sw.appendChild(icon);
    // Reuse the persistent input element. Sync value only when the user
    // isn't mid-typing: while focused (or a debounced dispatch is pending)
    // the INPUT is the source of truth — state.search lags it by design.
    // Syncing here would clobber buffered keystrokes (the prod bug).
    latestDispatch = dispatch;
    if (!searchInputFocused && !searchPending && searchInput.value !== state.search) {
      searchInput.value = state.search;
    }
    sw.appendChild(searchInput);
    if (state.search) {
      const clr = el('button', CLS_SEARCH_CLEAR);
      clr.textContent = '×';
      clr.title = 'Clear search';
      clr.setAttribute('aria-label', 'Clear search');
      clr.addEventListener('click', () => {
        // 0.205.0 — cancel any pending debounce/blur flush, or it would
        // re-apply the text the user just cleared one tick later.
        if (searchDebounce) clearTimeout(searchDebounce);
        searchPending = false;
        searchInput.value = '';
        dispatch({ type: 'SET_SEARCH', q: '' });
      });
      sw.appendChild(clr);
    }
    inner.appendChild(sw);
    inner.appendChild(mkSep());

    /* 6. "Colors:" label + 7. Category chips */
    const clrLbl = el('span', CLS_FILTERBAR_LABEL);
    clrLbl.textContent = 'Colors:';
    inner.appendChild(clrLbl);
    CLOUD_NIMBUS_CATEGORIES.forEach((cat) => {
      const n = data.stats.categoryCounts[cat.label] || 0;
      if (n <= 0) return;
      const chip = el('span', CLS_LEGEND_CHIP);
      const sw2 = el('span', CLS_LEGEND_SWATCH);
      sw2.style.background = cat.color;
      chip.appendChild(sw2);
      const txt = el('span', CLS_LEGEND_TEXT);
      txt.textContent = cat.label + ' (' + n + ')';
      chip.appendChild(txt);
      inner.appendChild(chip);
    });
    inner.appendChild(mkSep());

    /* 9. Team pill + capacity */
    const active = CLOUD_NIMBUS_POOL.filter((m) => m.active !== false);
    const totalH = active.reduce((s, m) => s + m.hoursPerMonth, 0);

    const teamWrap = el('span', 'inline-flex items-center gap-1');
    const teamBtn = el('button', CLS_TEAM_PILL);
    teamBtn.title = 'Edit team resource capacity';
    const tLbl = document.createElement('span');
    tLbl.textContent = 'Team';
    teamBtn.appendChild(tLbl);
    const tCnt = el('span', 'font-mono text-indigo-500');
    tCnt.textContent = active.length + '×';
    teamBtn.appendChild(tCnt);
    teamBtn.addEventListener('click', () => {
      // 0.196.0 — open the NG-owned Team/capacity modal (or host override).
      // IIFEApp.dispatch() intercepts this intent. See docs/ng-ui-conventions.md.
      p.dispatch({ type: 'TEAM_OPEN' });
    });
    teamWrap.appendChild(teamBtn);
    const cap = el('span', CLS_CAPACITY_TEXT);
    cap.textContent = totalH + 'h/mo';
    teamWrap.appendChild(cap);
    inner.appendChild(teamWrap);

    /* 10. Auto-Schedule — 0.196.0: opens the NG-owned Auto-Schedule modal,
       which runs the in-bundle scheduler (or hands off to a host override,
       e.g. DH's server-side ETA service). IIFEApp.dispatch() intercepts the
       intent; see docs/ng-ui-conventions.md. */
    const autoBtn = el('button', CLS_AUTO_SCHED_BTN);
    autoBtn.textContent = 'Auto-Schedule';
    autoBtn.addEventListener('click', () => {
      p.dispatch({ type: 'AUTOSCHEDULE_OPEN' });
    });
    inner.appendChild(autoBtn);

    /* 11. flex-1 fill */
    const spacer = el('div', 'flex-1');
    inner.appendChild(spacer);

    /* 12. Count label */
    const count = el('span', CLS_COUNT_LABEL);
    count.textContent =
      data.stats.total + ' items · ' +
      data.stats.scheduled + ' scheduled · ' +
      data.stats.needDates + ' need dates';
    inner.appendChild(count);

    /* 13. Reset changes link */
    if (state.pendingPatchCount > 0) {
      const rst = el('button', CLS_RESET_LINK);
      rst.textContent = 'Reset changes';
      rst.addEventListener('click', () => dispatch({ type: 'RESET_PATCHES' }));
      inner.appendChild(rst);
    }

    // 0.185.12 / 0.204.0 — restore search-input focus + caret if the user
    // was typing. The synchronous call alone was SILENTLY SWALLOWED under
    // LWS when the element had only just been re-appended (the prod
    // one-char-search bug), so we also retry on a deferred tick after the
    // browser finishes attaching the node. Caret restores to the saved
    // position only if the value hasn't moved on (debounced typing).
    if (hadSearchFocus) {
      const restore = (): void => {
        try { searchInput.focus(); } catch (_e) { /* ok */ }
        if (selStart !== null && selEnd !== null && !searchPending) {
          try { searchInput.setSelectionRange(selStart, selEnd); } catch (_e) { /* ok */ }
        }
      };
      restore();
      try { setTimeout(restore, 0); } catch (_e) { /* ok */ }
    }
  }

  render(initial);
  return {
    el: root,
    update: render,
    destroy() {
      // 0.205.0 — a pending debounce flush must not dispatch into a
      // torn-down slot tree ~180ms after unmount.
      if (searchDebounce) clearTimeout(searchDebounce);
      searchPending = false;
      clear(root); if (root.parentNode) root.parentNode.removeChild(root);
    },
  };
}
