const root = document.documentElement;
const siteHeader = document.querySelector('.site-header');
const backToTop = document.body.matches('.walkthrough, .developer-guide')
  ? document.createElement('button') : null;
if (backToTop) {
  backToTop.type = 'button';
  backToTop.className = 'back-to-top';
  backToTop.hidden = true;
  backToTop.setAttribute('aria-label', 'Back to top');
  backToTop.title = 'Back to top';
  backToTop.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 12 6-6 6 6M12 6v12"/></svg>';
  backToTop.addEventListener('click', () => {
    siteHeader?.querySelector('.walkthrough-link')?.focus({ preventScroll: true });
    // The shared CSS enables smooth scrolling only without reduced motion.
    window.scrollTo({ top: 0 });
  });
  backToTop.addEventListener('blur', () => scheduleChapter());
  document.body.append(backToTop);
  document.body.classList.add('has-back-to-top');
}
if (siteHeader) {
  const updateHeaderHeight = () => {
    root.style.setProperty('--site-header-height', `${siteHeader.getBoundingClientRect().height}px`);
  };
  updateHeaderHeight();
  // Text resizing and wrapping can change the sticky header without a window resize.
  new ResizeObserver(updateHeaderHeight).observe(siteHeader);
}
const themeButton = document.querySelector('.theme-toggle');
const screenshots = [...document.querySelectorAll('img[data-light][data-dark]')];
const nearbyImages = new Set();
const preparedImages = new Map();
const screenshotSource = (img) => root.classList.contains('dark') ? img.dataset.dark : img.dataset.light;
function prepareImage(source) {
  if (!preparedImages.has(source)) {
    const image = new Image();
    image.decoding = 'async';
    image.src = source;
    const ready = image.decode().catch(() => {
      if (preparedImages.get(source) === ready) preparedImages.delete(source);
    });
    preparedImages.set(source, ready);
    // Keep prefetching bounded as the reader moves through the walkthrough.
    if (preparedImages.size > 16) preparedImages.delete(preparedImages.keys().next().value);
  }
  return preparedImages.get(source);
}
function showScreenshot(img) {
  const source = screenshotSource(img);
  if (!img.complete) img.setAttribute('data-image-pending', '');
  if (img.getAttribute('src') === source && (!img.complete || img.naturalWidth > 0)) return;
  if (nearbyImages.has(img)) {
    void prepareImage(source).then(() => {
      // A rapid theme change must not restore an older screenshot.
      if (screenshotSource(img) === source) {
        img.setAttribute('data-image-pending', '');
        img.src = source;
      }
    });
  } else {
    img.setAttribute('data-image-pending', '');
    img.src = source;
  }
}
screenshots.forEach((img) => {
  img.decoding = 'async';
  img.addEventListener('load', () => {
    void img.decode().catch(() => {}).then(() => {
      if (img.complete) img.removeAttribute('data-image-pending');
    });
  });
  img.addEventListener('error', () => img.removeAttribute('data-image-pending'));
});
const screenshotObserver = new IntersectionObserver((entries) => {
  entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) {
      nearbyImages.delete(target);
      return;
    }
    nearbyImages.add(target);
    // Prepare this section's other screenshots before its tabs are selected.
    const tour = target.closest('[data-visual-tour]');
    (tour ? tour.querySelectorAll('img[data-light][data-dark]') : [target]).forEach((img) => {
      void prepareImage(screenshotSource(img));
    });
  });
}, { rootMargin: '160px' });
screenshots.forEach((img) => screenshotObserver.observe(img));
const prepareTheme = () => nearbyImages.forEach((img) => {
  void prepareImage(root.classList.contains('dark') ? img.dataset.light : img.dataset.dark);
});
themeButton?.addEventListener('pointerenter', prepareTheme);
themeButton?.addEventListener('focus', prepareTheme);
screenshots.forEach(showScreenshot);
// The HTML sources are light; reveal dark screenshots only after selecting their sources.
root.setAttribute('data-screenshots-ready', '');

const dialog = document.querySelector('.image-dialog');
const dialogImage = dialog?.querySelector('img');
const dialogCaption = dialog?.querySelector('p');
let lastTrigger;
document.addEventListener('jb-theme-change', () => {
  screenshots.forEach(showScreenshot);
  if (dialog?.open) dialogImage.src = screenshotSource(lastTrigger.querySelector('img'));
});
function sizeViewer() {
  if (dialogImage?.naturalWidth) {
    // One source pixel per screen pixel, including browser zoom / Retina density.
    dialog.style.setProperty('--image-width', `${dialogImage.naturalWidth / devicePixelRatio}px`);
  }
}
dialogImage?.addEventListener('load', sizeViewer);
window.addEventListener('resize', sizeViewer);
document.querySelectorAll('[data-enlarge]').forEach((button) => {
  button.addEventListener('click', () => {
    const img = button.querySelector('img');
    lastTrigger = button;
    dialogImage.src = screenshotSource(img);
    dialogImage.alt = img.alt;
    dialogCaption.textContent = img.alt;
    sizeViewer();
    dialog.showModal();
  });
});
dialog?.querySelector('button')?.addEventListener('click', () => dialog.close());
dialog?.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});
dialog?.addEventListener('close', () => lastTrigger?.focus());

document.querySelectorAll('[data-visual-tour]').forEach((tour) => {
  const controls = [...tour.querySelectorAll('[data-show-visual]')];
  const panels = [...tour.querySelectorAll('[data-visual-panel]')];
  const status = tour.querySelector('.visual-status');
  function select(button, announce = true) {
    controls.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    panels.forEach((panel) => {
      panel.hidden = panel.id !== button.dataset.showVisual;
      if (!panel.hidden) panel.querySelectorAll('img[data-light][data-dark]').forEach(showScreenshot);
    });
    if (announce) {
      status.textContent = `${controls.indexOf(button) + 1} of ${controls.length}: ${button.textContent.trim()}`;
      scheduleChapter();
    }
  }
  controls.forEach((button, index) => {
    button.addEventListener('click', () => select(button));
    const preparePanel = () => {
      panels.find((panel) => panel.id === button.dataset.showVisual)
        ?.querySelectorAll('img[data-light][data-dark]').forEach((img) => {
          void prepareImage(screenshotSource(img));
        });
    };
    button.addEventListener('pointerenter', preparePanel);
    button.addEventListener('focus', preparePanel);
    button.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % controls.length;
      if (event.key === 'ArrowLeft') next = (index + controls.length - 1) % controls.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = controls.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      controls[next].focus();
      select(controls[next]);
    });
  });
  tour.classList.add('is-enhanced');
  select(controls[0], false);
});

const chapters = [...document.querySelectorAll(document.body.matches('.legal-page')
  ? '.section > h2[id]' : 'main > [id]')];
const chapterNavigation = document.querySelector('.chapter-nav');
const links = [...(chapterNavigation?.querySelectorAll('a') ?? [])];
// Use the current positions rather than only the last observer transition.
// This also handles jumping back to the top or expanding a long chapter.
let navigationFrame = 0;
let activeChapterLink;
function updateChapter() {
  navigationFrame = 0;
  if (backToTop)
    backToTop.hidden = scrollY <= innerHeight && document.activeElement !== backToTop;
  if (!chapterNavigation || getComputedStyle(chapterNavigation).display === 'none') return;
  const marker =
    (document.querySelector('.site-header')?.getBoundingClientRect().height || 0) + 100;
  let active = chapters[0];
  for (const chapter of chapters) {
    if (chapter.getBoundingClientRect().top <= marker) active = chapter;
    else break;
  }
  // A short final chapter cannot always reach the tracking line above the footer.
  if (scrollY > 0 && Math.ceil(scrollY + innerHeight) >= root.scrollHeight)
    active = chapters.at(-1);
  const nextLink = links.find((link) => active && link.hash === '#' + active.id);
  if (nextLink !== activeChapterLink) {
    activeChapterLink?.removeAttribute('aria-current');
    nextLink?.setAttribute('aria-current', 'location');
    activeChapterLink = nextLink;
  }
  // Legal menus scroll internally; revealing a section must not move the page.
  const menu = document.body.matches('.legal-page') && chapterNavigation.querySelector('nav');
  if (menu && nextLink && menu.scrollHeight > menu.clientHeight) {
    const bounds = menu.getBoundingClientRect();
    const item = nextLink.getBoundingClientRect();
    if (item.top < bounds.top) menu.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom;
  }
}
function scheduleChapter() {
  if (!navigationFrame) navigationFrame = requestAnimationFrame(updateChapter);
}
window.addEventListener('scroll', scheduleChapter, { passive: true });
window.addEventListener('resize', scheduleChapter);
document.addEventListener('load', scheduleChapter, true);
updateChapter();
document.querySelectorAll('.mobile-contents a').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(link.hash.slice(1));
    if (target?.hasAttribute('tabindex')) target.focus({ preventScroll: true });
    link.closest('details').open = false;
  });
});
document.querySelectorAll('[data-command-tabs]').forEach((group) => {
  const tabs = [...group.querySelectorAll('[role="tab"]')];
  const panels = [...group.querySelectorAll('[role="tabpanel"]')];
  function select(tab) {
    tabs.forEach((item) => {
      item.setAttribute('aria-selected', String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
    });
    panels.forEach((panel) => {
      panel.hidden = panel.id !== tab.getAttribute('aria-controls');
    });
    scheduleChapter();
  }
  function revealHash(hash) {
    const target = document.getElementById(hash.slice(1));
    const panel = target?.closest('[role="tabpanel"]');
    if (!panels.includes(panel)) return;
    select(tabs.find((tab) => tab.getAttribute('aria-controls') === panel.id));
    const details = target.closest('details');
    if (details) details.open = true;
    target.scrollIntoView();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[next]);
      tabs[next].focus();
    });
  });
  group.classList.add('is-enhanced');
  select(tabs[0]);
  window.addEventListener('hashchange', () => revealHash(location.hash));
  document.querySelectorAll('a[data-open-details]').forEach((link) => {
    link.addEventListener('click', () => revealHash(link.hash));
  });
  revealHash(location.hash);
});

document.querySelectorAll('a[data-open-details]').forEach((link) => {
  function openDetails() {
    const target = document.getElementById(link.hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
  }
  link.addEventListener('click', openDetails);
  if (link.hash === location.hash) openDetails();
});
const copyButtons = [...document.querySelectorAll('.copy-code')];
const copyStatus = (label) => {
  const status = document.createElement('p');
  status.className = 'copy-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  status.setAttribute('aria-label', label);
  if (copyButtons.length) document.body.append(status);
  return status;
};
const copyConfirmation = copyStatus('Copy confirmation');
const copyFailure = copyStatus('Copy error');
let copiedButton;
let copyErrorButton;
let copyTimer;
let copyAttempt = 0;
const clearCopySuccess = () => {
  clearTimeout(copyTimer);
  if (copiedButton) copiedButton.textContent = 'Copy';
  copiedButton = null;
  copyConfirmation.textContent = '';
};
const clearCopyError = () => {
  if (copyErrorButton) copyErrorButton.textContent = 'Copy';
  copyErrorButton = null;
  copyFailure.textContent = '';
};
copyButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    const attempt = ++copyAttempt;
    const purpose = (button.getAttribute('aria-label') || 'Copy code').replace(/^Copy\s+/, '');
    clearCopyError();
    try {
      await navigator.clipboard.writeText(
        button.parentElement.querySelector('code').textContent.trim(),
      );
      if (attempt !== copyAttempt) return;
      clearCopySuccess();
      if (copyErrorButton === button) clearCopyError();
      copiedButton = button;
      button.textContent = 'Copied';
      copyConfirmation.textContent = `Copied ${purpose}.`;
      copyTimer = setTimeout(clearCopySuccess, 2000);
    } catch {
      // A late failure must not replace feedback from a newer attempt.
      if (attempt !== copyAttempt) return;
      if (copiedButton === button) clearCopySuccess();
      copyErrorButton = button;
      button.textContent = 'Select and copy the code';
      copyFailure.textContent = `Could not copy ${purpose}; select and copy the code manually.`;
    }
  });
});
