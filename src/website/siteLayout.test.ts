// @vitest-environment jsdom
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

const pages = [
  'index.html',
  'developers/index.html',
  'legal/privacy/index.html',
  'legal/disclaimer/index.html',
  '404.html',
];
const legalSource = 'legal/privacy-policy.md';
const privacyPage = 'legal/privacy/index.html';
let fixture: string;
const body = '<main id="main"><p>Keep this page’s content &amp; links.</p></main>';
beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'job-buddy-site-layout-'));
  mkdirSync(join(fixture, 'scripts'));
  cpSync(resolve('scripts/build-site.mjs'), join(fixture, 'scripts/build-site.mjs'));
  cpSync(resolve('scripts/site-templates'), join(fixture, 'scripts/site-templates'), {
    recursive: true,
  });
  symlinkSync(resolve('node_modules'), join(fixture, 'node_modules'), 'junction');
  writeFileSync(join(fixture, 'package.json'), JSON.stringify({ version: '9.8.7' }));
  mkdirSync(join(fixture, 'legal'));
  writeFileSync(
    join(fixture, legalSource),
    '---\nlast_updated: 2026-11-25\n---\n\n# Privacy Policy\n\nA **Markdown** privacy statement.\n',
  );
  writeFileSync(
    join(fixture, 'legal/disclaimer.md'),
    '---\nlast_updated: 2026-11-07\n---\n\n# Disclaimer\n\nRead the [privacy policy](../privacy/).\n',
  );
  for (const page of pages) {
    const path = join(fixture, 'docs', page);
    mkdirSync(resolve(path, '..'), { recursive: true });
    writeFileSync(
      path,
      `<!doctype html><body>\n    <!-- site:header:start -->\n    <!-- site:header:end -->\n${body}\n    <!-- site:footer:start -->\n    <!-- site:footer:end -->\n</body>\n`,
    );
  }
  mkdirSync(join(fixture, 'docs/demo'));
  writeFileSync(join(fixture, 'docs/demo/index.html'), `<!doctype html><body>${body}</body>`);
  mkdirSync(join(fixture, 'docs/assets'));
  for (const asset of [
    'assets/site.css',
    'assets/site.js',
    'assets/theme-init.js',
    'assets/theme-toggle.css',
    'legal/style.css',
  ]) {
    writeFileSync(join(fixture, 'docs', asset), 'abc');
  }
});
afterEach(() => rmSync(fixture, { recursive: true, force: true }));
function build(...args: string[]) {
  return execFileSync(process.execPath, [join(fixture, 'scripts/build-site.mjs'), ...args], {
    encoding: 'utf8',
  });
}
function read(page: string) {
  return readFileSync(join(fixture, 'docs', page), 'utf8');
}

it('propagates shared template and package-version changes to every page without changing content', () => {
  build();
  const template = join(fixture, 'scripts/site-templates/header.html');
  writeFileSync(template, readFileSync(template, 'utf8').replace('Job Buddy', 'Shared header'));
  writeFileSync(join(fixture, 'package.json'), JSON.stringify({ version: '9.8.8' }));
  build();
  for (const page of pages) {
    expect(read(page)).toMatch(/<span class="brand">[\s\S]*?Shared header\s*<\/span>/);
    expect(read(page)).toContain('releases/tag/v9.8.8');
    expect(read(page)).toContain('aria-label="Project links"');
    expect(read(page)).toContain('aria-label="Legal links"');
  }
  for (const page of ['index.html', 'developers/index.html', '404.html']) {
    expect(read(page)).toContain(body);
  }
  expect(read('index.html')).toContain('href="./" aria-current="page"');
  expect(read('developers/index.html')).toContain('href="../developers/" aria-current="page"');
  expect(read('legal/privacy/index.html')).toContain(
    'href="../../assets/icons/external-link.svg#external-link"',
  );
  expect(read('legal/privacy/index.html')).toContain(
    'href="../../legal/privacy/" aria-current="page"',
  );
  expect(read('legal/disclaimer/index.html')).toContain(
    'href="../../legal/disclaimer/" aria-current="page"',
  );
  expect(build('--check')).toContain('is current');
  const snapshot = pages.map(read);
  build();
  expect(pages.map(read)).toEqual(snapshot);
});

it('reports stale generated pages without writing during --check', () => {
  const snapshot = pages.map(read);
  const check = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs'), '--check'], {
    encoding: 'utf8',
  });
  expect(check.status).toBe(1);
  expect(check.stderr).toContain('Run pnpm build:site');
  expect(pages.map(read)).toEqual(snapshot);
});

it('detects stale and missing HTML and rebuilds it from legal Markdown', () => {
  build();
  const before = read(privacyPage);
  expect(before).toContain('<p>A <strong>Markdown</strong> privacy statement.</p>');
  expect(before).toContain('<time datetime="2026-11-25">25 November 2026</time>');

  const source = join(fixture, legalSource);
  writeFileSync(source, readFileSync(source, 'utf8').replace('privacy statement', 'notice'));
  rmSync(join(fixture, 'docs/legal/disclaimer'), { recursive: true });
  const check = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs'), '--check'], {
    encoding: 'utf8',
  });
  expect(check.status).toBe(1);
  expect(check.stderr).toContain(privacyPage);
  expect(check.stderr).toContain('legal/disclaimer/index.html');
  expect(read(privacyPage)).toBe(before);

  build();
  expect(read(privacyPage)).toContain('<p>A <strong>Markdown</strong> notice.</p>');
  expect(read('legal/disclaimer/index.html')).toContain('<a href="../privacy/">privacy policy</a>');
  expect(build('--check')).toContain('is current');
});

it.each([
  [legalSource, privacyPage],
  ['legal/disclaimer.md', 'legal/disclaimer/index.html'],
])('builds contents with unique, reachable targets from %s', (sourcePath, pagePath) => {
  const source = join(fixture, sourcePath);
  writeFileSync(
    source,
    readFileSync(source, 'utf8') +
      '\n## Data & **controls**\n\nFirst section.\n\n## Data & controls\n\nSecond section.\n' +
      '\n```md\n## This is code, not a section\n```\n',
  );
  build();
  const document = new DOMParser().parseFromString(read(pagePath), 'text/html');
  const headings = [...document.querySelectorAll('h2')];
  expect(headings.map((heading) => heading.id)).toEqual(['data-controls', 'data-controls-2']);
  for (const selector of ['.chapter-nav nav', '.mobile-contents nav']) {
    const links = [...document.querySelectorAll(`${selector} a`)];
    expect(links.map((link) => link.textContent)).toEqual(['Data & controls', 'Data & controls']);
    expect(links.map((link) => document.querySelector(link.getAttribute('href')!))).toEqual(
      headings,
    );
  }
});

it.each(['missing', 'duplicate', 'reversed'])(
  'rejects %s markers before writing any page',
  (problem) => {
    const page = 'developers/index.html';
    const start = '    <!-- site:header:start -->';
    const end = '    <!-- site:header:end -->';
    const invalid =
      problem === 'missing'
        ? read(page).replace(start, '')
        : problem === 'duplicate'
          ? read(page) + start
          : read(page)
              .replace(start, 'PLACEHOLDER')
              .replace(end, start)
              .replace('PLACEHOLDER', end);
    writeFileSync(join(fixture, 'docs', page), invalid);
    const snapshot = pages.map(read);
    const build = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs')], {
      encoding: 'utf8',
    });
    expect(build.status).toBe(1);
    expect(build.stderr).toContain('header region in docs/developers/index.html');
    expect(pages.map(read)).toEqual(snapshot);
  },
);

it('rejects a footer region surrounding the header before it can overwrite page content', () => {
  const page = 'index.html';
  const start = '    <!-- site:footer:start -->';
  writeFileSync(join(fixture, 'docs', page), start + '\n' + read(page).replace(start, ''));
  const snapshot = pages.map(read);
  const build = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs')], {
    encoding: 'utf8',
  });
  expect(build.status).toBe(1);
  expect(build.stderr).toContain('Overlapping or misordered website regions');
  expect(pages.map(read)).toEqual(snapshot);
});

it('versions local styles and scripts by content and detects stale URLs without writing', () => {
  writeFileSync(join(fixture, 'docs/assets/site.js'), 'abc');
  for (const page of ['index.html', 'developers/index.html', 'demo/index.html', '404.html']) {
    const prefix = page.includes('/') ? '../' : './';
    writeFileSync(
      join(fixture, 'docs', page),
      read(page) +
        `<link rel="stylesheet" href="${prefix}assets/site.css?mode=preview&amp;v=old#theme">` +
        `<script src="${prefix}assets/site.js"></script>` +
        '<script src="https://example.test/remote.js"></script>',
    );
  }
  build();
  for (const page of ['index.html', 'developers/index.html', 'demo/index.html', '404.html']) {
    expect(read(page)).toContain('site.css?mode=preview&amp;v=ba7816bf8f01#theme');
    expect(read(page)).toContain('site.js?v=ba7816bf8f01');
    expect(read(page)).toContain('src="https://example.test/remote.js"');
    expect(read(page)).toContain(body);
  }
  for (const page of [privacyPage, 'legal/disclaimer/index.html']) {
    expect(read(page)).toContain('href="../../assets/site.css?v=ba7816bf8f01"');
  }
  const before = [...pages, 'demo/index.html'].map(read);
  writeFileSync(join(fixture, 'docs/assets/site.css'), 'abcd');
  const check = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs'), '--check'], {
    encoding: 'utf8',
  });
  expect(check.status).toBe(1);
  expect(check.stderr).toContain('demo/index.html');
  expect(check.stderr).toContain(privacyPage);
  expect(check.stderr).toContain('legal/disclaimer/index.html');
  expect([...pages, 'demo/index.html'].map(read)).toEqual(before);
  build();
  for (const page of ['index.html', 'developers/index.html', 'demo/index.html', '404.html']) {
    expect(read(page)).toContain('site.css?mode=preview&amp;v=88d4266fd4e6#theme');
    expect(read(page)).toContain('site.js?v=ba7816bf8f01');
  }
  for (const page of [privacyPage, 'legal/disclaimer/index.html']) {
    expect(read(page)).toContain('href="../../assets/site.css?v=88d4266fd4e6"');
  }
  expect(build('--check')).toContain('is current');
  const after = [...pages, 'demo/index.html'].map(read);
  build();
  expect([...pages, 'demo/index.html'].map(read)).toEqual(after);
});

it('rejects a missing local asset before changing any page', () => {
  writeFileSync(
    join(fixture, 'docs/demo/index.html'),
    read('demo/index.html') + '<script src="missing.js"></script>',
  );
  const snapshot = [...pages, 'demo/index.html'].map(read);
  const result = spawnSync(process.execPath, [join(fixture, 'scripts/build-site.mjs')], {
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('missing.js');
  expect([...pages, 'demo/index.html'].map(read)).toEqual(snapshot);
});
