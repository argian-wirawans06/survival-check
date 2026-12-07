// Runtime config for Survival Check.
//
// SECURITY — server-side key design (same as the Track A project): this
// file intentionally contains NO API key and the browser never sends one.
// The CoinGecko Pro key is used only by scripts/fetch-snapshot.mjs,
// locally, to refresh the bundled snapshot. In the browser, live refresh
// and search use the keyless public CoinGecko API only.
//
// appUrl is the live public URL (GitHub Pages) — used in share text and
// share cards.
window.SURVIVAL_CONFIG = {
  apiBase: 'https://api.coingecko.com/api/v3',
  appUrl: 'https://argian-wirawans06.github.io/survival-check/',
};
