export const wordmark = 'M25.4276 72.9948L32.4134 40.129H47.2934L42.6229 62.1021H87.2629L84.9476 72.9948H25.4276ZM115.32 73.746C109.24 73.746 104.103 73.073 99.9092 71.7271C95.7539 70.3499 92.7297 68.3936 90.8366 65.8582C88.9755 63.3229 88.4142 60.318 89.1527 56.8436L89.2725 56.2802C90.0177 52.7745 91.8564 49.7697 94.7886 47.2656C97.7595 44.7302 101.612 42.7896 106.346 41.4437C111.119 40.0664 116.545 39.3778 122.625 39.3778C128.737 39.3778 133.871 40.0664 138.026 41.4437C142.188 42.7896 145.2 44.7302 147.061 47.2656C148.96 49.7697 149.538 52.7745 148.793 56.2802L148.673 56.8436C147.934 60.318 146.08 63.3229 143.109 65.8582C140.17 68.3936 136.33 70.3499 131.589 71.7271C126.855 73.073 121.432 73.746 115.32 73.746ZM117.615 62.9473C121.999 62.9473 125.568 62.4151 128.323 61.3509C131.116 60.2554 132.715 58.753 133.121 56.8436L133.241 56.2802C133.646 54.3709 132.682 52.8841 130.349 51.8198C128.053 50.7243 124.714 50.1766 120.33 50.1766C115.978 50.1766 112.405 50.7243 109.613 51.8198C106.826 52.8841 105.23 54.3709 104.825 56.2802L104.705 56.8436C104.299 58.753 105.26 60.2554 107.587 61.3509C109.92 62.4151 113.263 62.9473 117.615 62.9473ZM142.027 72.9948L169.989 40.129H187.605L201.547 72.9948H185.563L183.771 67.8771H162.123L158.011 72.9948H142.027ZM170.823 56.9845L168.592 59.8015H180.928L179.943 56.9845L177.655 49.0028H176.695L170.823 56.9845ZM204.021 72.9948L211.007 40.129H250.799C254.799 40.129 258.131 40.7863 260.796 42.101C263.493 43.4156 265.385 45.278 266.472 47.6882C267.592 50.0983 267.799 52.9623 267.094 56.2802L266.974 56.8436C266.269 60.1615 264.844 63.0255 262.7 65.4357C260.588 67.8458 257.904 69.7082 254.648 71.0228C251.425 72.3375 247.813 72.9948 243.813 72.9948H204.021ZM221.157 62.3838H244.629C246.325 62.3838 247.788 61.8987 249.018 60.9284C250.255 59.9267 251.056 58.5652 251.422 56.8436L251.542 56.2802C251.908 54.5587 251.682 53.2127 250.864 52.2424C250.053 51.2408 248.8 50.74 247.104 50.74H223.632L221.157 62.3838ZM266.208 72.9948L268.523 62.1021H290.843L293.198 51.0217H270.878L273.193 40.129H332.713L330.398 51.0217H308.078L305.723 62.1021H328.043L325.728 72.9948H266.208ZM330.584 72.9948L337.57 40.129H352.258L378.357 58.2521L382.21 40.129H397.09L390.104 72.9948H375.416L349.316 54.8717L345.464 72.9948H330.584ZM420.114 73.746C416.338 73.746 412.933 73.3547 409.9 72.5722C406.866 71.7897 404.321 70.6629 402.266 69.1917C400.211 67.7206 398.747 65.9521 397.874 63.8863C397.008 61.7891 396.851 59.4416 397.403 56.8436L397.522 56.2802C398.261 52.8058 400.116 49.801 403.087 47.2656C406.058 44.7302 409.91 42.7896 414.644 41.4437C419.417 40.0664 424.811 39.3778 430.827 39.3778C438.091 39.3778 444.046 40.2699 448.69 42.054C453.342 43.8069 456.592 46.2796 458.442 49.4723L442.595 53.7918C441.595 52.4772 439.936 51.4755 437.618 50.7869C435.339 50.067 432.344 49.7071 428.632 49.7071C423.96 49.7071 420.153 50.3018 417.212 51.4912C414.278 52.6493 412.595 54.2457 412.163 56.2802L412.043 56.8436C411.61 58.8782 412.612 60.4901 415.047 61.6796C417.489 62.8377 421.046 63.4168 425.718 63.4168C427.574 63.4168 429.514 63.3229 431.537 63.1351C433.568 62.916 435.503 62.6186 437.343 62.243C439.19 61.8361 440.749 61.3509 442.02 60.7875H426.132L427.33 55.1534H457.234L453.442 72.9948H441.922L443.899 65.9521H442.987C441.553 67.5798 439.673 68.9726 437.346 70.1308C435.02 71.2889 432.383 72.181 429.434 72.807C426.517 73.433 423.41 73.746 420.114 73.746Z'

export const loadingReelCss = `[data-softnav-loader] {
  display:none; position:fixed; inset:0 0 0 var(--loader-left, 0px);
  z-index:20; place-items:center; pointer-events:none;
  background:var(--color-oai-bg-primary, white); color:var(--color-oai-text-primary, black);
}
[data-softnav-loader][data-state="pending"] { display:grid }
[data-loading-reel] svg { width:min(75%, 485px); height:auto; pointer-events:none }
[data-loading-reel] use { animation:tensho-reel 2s var(--ease-out) infinite }
@keyframes tensho-reel {
  0%, 12% { transform:translate(-20px,56px); opacity:0 }
  25%, 37% { transform:translate(-20px,28px); opacity:.1 }
  50%, 62% { transform:translate(0,0); opacity:1 }
  75%, 87% { transform:translate(19px,-28px); opacity:.1 }
  99% { transform:translate(38px,-56px); opacity:0 }
  100% { transform:translate(-20px,56px); opacity:0 }
}
@media (prefers-reduced-motion: reduce) {
  [data-loading-reel] use { display:none; animation:none }
  [data-loading-reel] use:nth-of-type(3) { display:inline }
}
`

export function homeSplash() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/tailwind.css">
<style>
#tensho-boot { position:fixed; inset:0; display:grid; place-items:center; z-index:100;
  background:var(--color-oai-bg-primary, white); color:var(--color-oai-text-primary, black);
  --ease-out:cubic-bezier(0.22, 1, 0.36, 1); }
body:has(main[data-app-ready]) #tensho-boot:not([data-hold]), body:has([data-app-ready]) #tensho-boot:not([data-hold], [data-await-hydration]) { display:none }
body:has([data-app-ready]) #tensho-boot { pointer-events:none }
${loadingReelCss}</style></head><body>
<div id="tensho-boot" data-loading-reel role="status" aria-label="Loading">
<svg viewBox="0 0 485 113" fill="currentColor" aria-hidden="true">
<defs><path id="tensho-loading-word" d="${wordmark}"/></defs>
${[0, -500, -1000, -1500].map(delay => `<use href="#tensho-loading-word" style="animation-delay:${delay}ms"/>`).join('')}
</svg></div>
<script>
  (() => {
    const splash = document.getElementById('tensho-boot');
    splash.setAttribute('data-await-hydration', '');
    window.addEventListener('error', event => {
      if (event.target instanceof HTMLScriptElement) splash.removeAttribute('data-await-hydration');
    }, true);
    const visible = () => !document.hidden && splash.getClientRects().length > 0;
    requestAnimationFrame(() => {
      if (!visible()) return;
      const frame = performance.now();
      requestAnimationFrame(() => {
        if (!visible()) return;
        splash.toggleAttribute('data-hold', true);
        setTimeout(() => splash.toggleAttribute('data-hold', false), Math.max(0, 400 - (performance.now() - frame)));
      });
    });
  })();
</script>`
}
