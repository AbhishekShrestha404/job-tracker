import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { Landing, LegalPage } from '../.prerender/prerender-entry.js';

const site = 'https://track-my-job-2026.vercel.app';
const pages = [
  { path: '/', title: 'JobTracker — Keep your job search in view', description: 'Keep every job application, deadline, and next step in one organized workspace.' },
  { path: '/privacy', title: 'Privacy Policy | JobTracker', description: 'Learn how JobTracker handles your account and job search information.', type: 'privacy' },
  { path: '/terms', title: 'Terms of Service | JobTracker', description: 'Read the terms for using JobTracker to organize your job applications.', type: 'terms' },
];

const template = await readFile('dist/index.html', 'utf8');
const legalCss = (await readdir('dist/assets')).find((name) => /^LegalPage-.*\.css$/.test(name));
if (!legalCss) throw new Error('Legal page stylesheet missing from the build');
for (const page of pages) {
    const content = renderToString(
      React.createElement(MemoryRouter, { initialEntries: [page.path] },
        page.type ? React.createElement(LegalPage, { type: page.type }) : React.createElement(Landing))
    );
    const html = template
      .replace('<div id="root"></div>', `<div id="root">${content}</div>`)
      .replace('</head>', `${page.type ? `<link rel="stylesheet" href="/assets/${legalCss}" />` : ''}</head>`)
      .replace(/<title>[^<]*<\/title>/, `<title>${page.title}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(" \/>)/, `$1${page.description}$2`)
      .replace(/(<link rel="canonical" href=")[^"]*(" \/>)/, `$1${site}${page.path}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(" \/>)/, `$1${page.title}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(" \/>)/, `$1${page.description}$2`)
      .replace(/(<meta property="og:url" content=")[^"]*(" \/>)/, `$1${site}${page.path}$2`);
    const directory = page.path === '/' ? 'dist' : join('dist', page.path.slice(1));
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'index.html'), html);
}
