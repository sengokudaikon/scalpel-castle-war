/** Scalpel's own look, from its theme variables. Its utility classes can't be
 *  used here: they only exist when Scalpel happens to use the same ones. The map
 *  window also lacks Scalpel's focus and placeholder rules, so they're repeated.
 *  Everything behind text is solid: the game must not show through it. */
export const CSS = `
.cw { --base: var(--bg-solid); background: var(--base); font-size: 12px; line-height: 1.4; color: var(--text); padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px;
  caret-color: var(--accent); min-height: 100%; box-sizing: border-box;
  --sunk: color-mix(in srgb, #000 28%, var(--base)); --raised: color-mix(in srgb, #fff 8%, var(--base));
  --raised-hover: color-mix(in srgb, #fff 15%, var(--base)); --pressed: color-mix(in srgb, #fff 18%, var(--base)) }
.cw-dim { color: var(--text-dim) }
.cw-row { display: flex; align-items: center; gap: 8px }
.cw-grow { flex: 1 }
.cw button, .cw select, .cw input { font-family: inherit }

.cw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 4px 10px;
  border: 0; border-radius: 4px; background: var(--raised); color: var(--text); font-size: 12px; cursor: pointer }
.cw-btn:hover { background: var(--raised-hover) }
.cw-btn:disabled { opacity: .4; cursor: default }
.cw-btn[aria-pressed=true] { background: var(--pressed) }
.cw-icon { width: 28px; padding: 0; flex: none }
.cw-btn > svg:not([width]) { width: 14px; height: 14px; flex: none; display: block }
.cw-quiet { background: transparent; color: var(--text-dim) }
.cw-quiet:hover { color: var(--text) }

.cw .cw-field { width: 100%; box-sizing: border-box; border: 0; border-radius: var(--radius); background-color: var(--sunk); color: var(--text); padding: 8px 12px;
  font: 12px var(--font-mono) }
.cw .cw-field::placeholder { color: var(--text-dim); opacity: 1 }
.cw .cw-league { width: auto; border-radius: 4px; min-height: 28px; padding: 4px 28px 4px 10px }

.cw-tabs { display: flex; padding: 2px; border-radius: 6px; background: var(--sunk) }
.cw-tabs button { flex: 1 1 auto; min-height: 26px; padding: 4px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--text-dim);
  font-size: 12px; white-space: nowrap; cursor: pointer }
.cw-tabs button:hover { background: var(--raised); color: var(--text) }
.cw-tabs button[aria-pressed=true] { background: var(--accent); color: var(--bg-solid); font-weight: 600 }

.cw-factions { display: flex; gap: 6px }
.cw-factions .cw-btn { flex: 1 }
.cw-factions strong { font-variant-numeric: tabular-nums }
.cw-factions[data-only] .cw-btn[aria-pressed=false] { background: var(--base); color: var(--text-dim) }

.cw-notice { display: flex; align-items: flex-start; gap: 8px; width: 100%; box-sizing: border-box; padding: 8px 10px; border: 0; border-radius: 4px;
  background: color-mix(in srgb, var(--tone) 16%, var(--base)); color: var(--text); font-size: 12px; line-height: 1.4; text-align: left }
.cw-notice svg { width: 14px; height: 14px; flex: none; margin-top: 1px; color: var(--tone) }
button.cw-notice { cursor: pointer }
button.cw-notice:hover { background: color-mix(in srgb, var(--tone) 26%, var(--base)) }

.cw-list { display: flex; flex-direction: column; margin: 0 -8px }
.cw-item { display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 4px 8px; border: 0; border-radius: 4px; background: none;
  color: var(--text); font-size: 12px; text-align: left; cursor: pointer }
.cw-item:hover { background: var(--bg-hover) }
.cw-item > * { flex: 0 1 auto; min-width: 0 }
.cw-item > .cw-dim { flex-shrink: 1000; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.cw-item > svg, .cw-item > :last-child { flex: none }
.cw-item > :last-child { margin-left: auto; text-align: right; font-variant-numeric: tabular-nums }
.cw-empty { padding: 12px 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; color: var(--text-dim) }

.cw-card { background: var(--sunk); border-radius: 6px; padding: 10px 12px }
.cw-title { font-size: 14px; font-weight: 700; line-height: 1.3 }
.cw-verdict { margin: 4px 0 10px; font-size: 13px; font-weight: 600 }
.cw-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px 16px; margin: 0; font-variant-numeric: tabular-nums }
.cw-facts dt { color: var(--text-dim); font-size: 11px } .cw-facts dd { margin: 0 }
.cw-near { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 10px }
.cw-near .cw-dim { margin-right: 4px; font-size: 11px }

.cw-group { display: flex; flex-direction: column; gap: 10px } .cw-group .settings-section-title { line-height: 1.2 }
.cw-group + .cw-group { margin-top: 24px }
.cw-group label { display: block; font-size: 11px; color: var(--text-dim) }
.cw-group .cw-field { margin-top: 2px }
.cw-hint { margin: 0; font-size: 11px; color: var(--text-dim); max-width: 70ch }
.cw-foot { margin-top: auto; padding-top: 6px; font-size: 11px; color: var(--text-dim) }
.cw a { color: var(--accent) }

.cw-map { position: relative } .cw-panel { display: flex; flex-direction: column; gap: 10px }
.cw-tools { position: absolute; right: 0; bottom: 0; display: flex; gap: 4px }
.cw-tools .cw-btn { background: var(--bg-hover) } .cw-tools .cw-btn:hover { background: color-mix(in srgb, var(--bg-hover) 80%, #fff) }
.cw-float { position: absolute; padding: 8px 10px; border-radius: 4px; background: var(--bg-solid); box-shadow: 0 2px 10px rgba(0,0,0,.45) }
.cw-key { right: 0; bottom: 34px; display: grid; grid-template-columns: 22px auto; gap: 5px 8px; align-items: center }
.cw-key svg { width: 22px; height: 16px; display: block }

.cw-popped { --base: var(--bg-card); height: 100%; container-type: inline-size; padding-bottom: 10px }
.cw-popped > * { flex: none } .cw-popped > .cw-row { flex-wrap: wrap }
.cw-popped > .cw-map { flex: 1 1 0; min-height: 120px }
.cw-popped > .cw-panel { flex: 0 1 auto; max-height: 50%; overflow: hidden auto }
.cw-popped .cw-factions { gap: 4px } .cw-popped .cw-factions .cw-btn { flex: none; padding: 4px 8px }
@container (max-width: 400px) { .cw-age { display: none } .cw-tabs button { font-size: 11px; padding: 4px 2px } }
@container (max-width: 340px) {
  .cw-popped > .cw-row { gap: 4px } .cw-popped > .cw-row > .cw-grow { display: none }
  .cw .cw-league { width: 72px; padding: 4px 22px 4px 8px; background-position: right 7px center }
  .cw-popped .cw-factions .cw-btn { padding: 4px 5px; gap: 4px }
  .cw-item > .cw-dim:not(:last-child) { display: none }
}

.cw :is(button, select, input, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.cw .cw-field:focus-visible { outline: 1px solid var(--accent); outline-offset: 0 }
.cw-tabs button:focus-visible { outline-offset: -2px; outline-color: var(--text) }
`
