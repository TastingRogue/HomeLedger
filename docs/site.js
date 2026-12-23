const byId = (id) => document.getElementById(id);
const themes = document.querySelectorAll('[data-view]');
for (const button of themes) {
  button.onclick = () => {
    const cyber = button.dataset.view === 'dashboard-cyberpunk';
    for (const option of themes) option.setAttribute('aria-pressed', String(option === button));
    const shot = byId('shot');
    const next = button.dataset.view;
    if (shot.srcset) shot.srcset = shot.srcset.replaceAll(/dashboard(?:-cyberpunk)?/g, next);
    shot.src = byId('full').href = new URL(next + '.jpg', shot.src).href;
    shot.height = cyber ? 1396 : 1330;
    shot.alt =
      (cyber ? 'Cyberpunk' : 'Normal') +
      ' · ' +
      (shot.dataset.alt || 'Account balances and cash flow');
  };
}
