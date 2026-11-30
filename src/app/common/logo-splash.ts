const LOGO_SRC = 'assets/images/Logo/CheckenLogo.jpg';
const HOLD_MS = 1300;
const FLY_MS = 850;
const READ_MS = 800;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** the title bar's logo, once the first page has put it on screen */
async function findTarget(): Promise<HTMLElement | null> {
  for (let tries = 0; tries < 90; tries++) {
    const logo = document.querySelector<HTMLElement>('.navbar-logo');
    if (logo?.getBoundingClientRect().width) return logo;
    await nextFrame();
  }
  return null;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent.appendChild(node);
  return node;
}

/** the full-screen layer: coloured backdrop, big logo and two lines of words; it lives on <body> */
function createSplash(title: string, detail: string) {
  const splash = element('div', 'logo-splash', document.body);
  splash.setAttribute('role', 'status');
  const backdrop = element('div', 'logo-splash-backdrop', splash);
  const logo = element('img', 'logo-splash-logo', splash);
  logo.src = LOGO_SRC;
  logo.alt = '';
  const words = element('div', 'logo-splash-words', splash);
  element('strong', '', words).textContent = title;
  element('span', '', words).textContent = detail;
  return { splash, backdrop, logo, words };
}

/** the transform that lays the big logo exactly over the title bar's one */
function overTarget(big: HTMLElement, target: HTMLElement): string {
  const from = big.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${to.width / from.width})`;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Sign-in to app: the logo arrives large in the middle of the screen, the app opens behind it, then the logo
 * shrinks into its own place on the title bar. It lives on <body> so that it outlasts the change of page.
 */
export async function playLogoSplash(name: string, openApp: () => Promise<unknown>): Promise<void> {
  const still = reducedMotion();
  const { splash, backdrop, logo, words } = createSplash(name, 'กำลังเตรียมระบบ…');

  let target: HTMLElement | null = null;
  try {
    await wait(HOLD_MS);
    await openApp();
    target = await findTarget();
    if (!target || still) {
      await splash.animate({ opacity: [1, 0] }, { duration: 300, fill: 'forwards' }).finished;
      return;
    }
    target.style.visibility = 'hidden'; // one logo on screen: the flying one
    await nextFrame();

    const landing = overTarget(logo, target);
    words.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' });
    backdrop.animate({ opacity: [1, 0] }, { duration: FLY_MS * 0.75, delay: FLY_MS * 0.2, easing: 'ease-in', fill: 'forwards' });
    await logo.animate(
      [
        { transform: 'translate(0, 0) scale(1)', easing: 'ease-out' },
        // a small swell before it springs away
        { transform: 'translate(0, 0) scale(1.12)', offset: 0.2, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
        { transform: landing },
      ],
      { duration: FLY_MS, fill: 'forwards' },
    ).finished;

    target.style.visibility = '';
    target.animate({ scale: ['1', '1.25', '0.94', '1'] }, { duration: 360, easing: 'ease-out' });
  } finally {
    if (target) target.style.visibility = '';
    splash.remove();
  }
}

let leaving = false;

/**
 * The first half of signing out, the same trip backwards: the title bar's logo grows out to the middle of the
 * screen with the news. Resolves once it has been read, with the function that takes this layer away again.
 */
export async function playLogoutSplash(): Promise<(() => void) | null> {
  if (leaving) return null; // a second tap while it is already running
  leaving = true;
  const still = reducedMotion();
  const target = document.querySelector<HTMLElement>('.navbar-logo');
  const { splash, backdrop, logo, words } = createSplash('กำลังออกจากระบบ', 'แล้วพบกันใหม่');
  splash.classList.add('is-leaving');
  const remove = () => {
    if (target) target.style.visibility = '';
    splash.remove();
    leaving = false;
  };
  try {
    const start = target?.getBoundingClientRect().width && !still ? overTarget(logo, target) : null;
    if (start) target!.style.visibility = 'hidden';
    backdrop.animate({ opacity: [0, 1] }, { duration: still ? 200 : FLY_MS * 0.7, easing: 'ease-out', fill: 'both' });
    const grow = logo.animate(
      start
        ? [
            { transform: start, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
            { transform: 'translate(0, 0) scale(1.12)', offset: 0.8, easing: 'ease-in-out' },
            { transform: 'translate(0, 0) scale(1)' },
          ]
        : { opacity: [0, 1] },
      { duration: still ? 200 : FLY_MS, fill: 'both' },
    );
    // the news comes as the logo arrives
    words.animate({ opacity: [0, 1] }, { duration: 250, delay: still ? 0 : FLY_MS * 0.75, fill: 'both' });
    await grow.finished;
    await wait(READ_MS);
  } catch {
    // an animation that failed must not keep anyone signed in
  }
  return remove;
}
