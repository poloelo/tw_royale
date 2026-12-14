// Passage UI : une infobulle rapide sur chaque élément de l'interface. Tout élément qui porte un `title` (ou un
// `data-tip`) l'affiche au survol, après un court délai, dans une bulle au style du jeu (la bulle native du navigateur
// arrive trop tard et se lit mal).
const DELAY = 250;

export function bindTips() {
  const tip = document.createElement('div');
  tip.id = 'uitip';
  tip.className = 'hidden';
  document.body.appendChild(tip);
  let cur: HTMLElement | null = null, timer = 0, mx = 0, my = 0;
  const place = () => {
    const r = tip.getBoundingClientRect();
    let x = mx + 14, y = my + 18;
    if (x + r.width > window.innerWidth - 6) x = Math.max(6, mx - r.width - 10);
    if (y + r.height > window.innerHeight - 6) y = Math.max(6, my - r.height - 12);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  };
  const hide = () => { cur = null; clearTimeout(timer); tip.classList.add('hidden'); };
  document.addEventListener('mouseover', (e) => {
    const t = (e.target as HTMLElement).closest?.<HTMLElement>('[title], [data-tip]');
    if (t === cur) return;
    hide();
    if (!t || t.closest('#tooltip')) return;
    // le texte passe du `title` (bulle native) à `data-tip`
    if (t.title) { t.dataset.tip = t.title; t.removeAttribute('title'); }
    if (!t.dataset.tip) return;
    cur = t;
    timer = window.setTimeout(() => {
      if (cur !== t || !t.isConnected) return;
      tip.textContent = t.dataset.tip ?? '';
      tip.classList.remove('hidden');
      place();
    }, DELAY);
  });
  document.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; if (cur && !tip.classList.contains('hidden')) place(); });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('mouseleave', hide);
}
