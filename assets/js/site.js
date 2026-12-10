(() => {
  const root = document.documentElement;
  const button = document.getElementById('theme-toggle');
  const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;
  const getSaved = () => { try { return localStorage.getItem('theme'); } catch (_) { return null; } };
  const apply = (theme) => {
    root.dataset.theme = theme;
    if (button) {
      button.textContent = theme === 'dark' ? '라이트 모드' : '다크 모드';
      button.setAttribute('aria-pressed', String(theme === 'dark'));
    }
  };
  const saved = getSaved();
  apply(saved === 'light' || saved === 'dark' ? saved : (systemDark() ? 'dark' : 'light'));
  if (button) button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try { localStorage.setItem('theme', next); } catch (_) {}
  });
  const input = document.getElementById('post-search');
  const status = document.getElementById('search-status');
  const list = document.getElementById('post-list');
  if (input && list && status) {
    const cards = Array.from(list.querySelectorAll('[data-post]'));
    const filter = () => {
      const tokens = input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      let matches = 0;
      cards.forEach(card => {
        const searchable = card.dataset.search.toLocaleLowerCase();
        const show = tokens.every(token => searchable.includes(token));
        card.hidden = !show;
        if (show) matches++;
      });
      status.textContent = tokens.length ? (matches ? matches + '개 글을 찾았습니다.' : '검색 결과가 없습니다.') : '';
    };
    input.addEventListener('input', filter);
    filter();
  }
})();
