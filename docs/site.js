const byId = (id) => document.getElementById(id);
const themes = document.querySelectorAll('[data-view]');
for (const button of themes) {
  button.onclick = () => {
    const cyber = button.dataset.view === 'dashboard-cyberpunk';
    for (const option of themes) option.setAttribute('aria-pressed', String(option === button));
    byId('shot').src = byId('full').href = 'screenshots/' + button.dataset.view + '.jpg';
    byId('shot').alt =
      (cyber ? 'Cyberpunk' : 'Normal') + ' dashboard with fictional balances and cash flow';
  };
}
