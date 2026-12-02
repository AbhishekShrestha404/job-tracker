import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function mockApi(page) {
  const state = { signedIn: false, pendingEmail: null, verificationRequests: 0, applications: [], resumes: [], coverLetters: [], versions: {}, credits: 10, aiEnabled: false, usageUnavailable: false, consent: null };
  const user = { id: 'user-1', name: 'Test User', email: 'test@example.com', provider: 'password' };
  const reply = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

  await page.route('http://127.0.0.1:4173/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    let body = {};
    if (request.headers()['content-type']?.includes('application/json')) body = request.postDataJSON() || {};

    if (path === '/api/auth/me' && method === 'GET')
      return reply(route, state.signedIn ? 200 : 401, state.signedIn ? { user } : { message: 'Not signed in' });
    if (path === '/api/auth/verification/confirm' && method === 'POST') {
      state.verificationRequests += 1;
      return reply(route, state.verificationRequests === 1 ? 200 : 400,
        state.verificationRequests === 1 ? { message: 'Email verified' } : { message: 'Verification link is invalid or expired' });
    }
    if (path === '/api/auth/login' && method === 'POST') {
      state.signedIn = true;
      return reply(route, 200, { user });
    }
    if (path === '/api/auth/register' && method === 'POST') {
      state.pendingEmail = body.email;
      return reply(route, 202, { message: 'Verification code sent', registrationToken: 'a'.repeat(64) });
    }
    if (path === '/api/auth/register/verify' && method === 'POST') {
      if (body.email !== state.pendingEmail || body.code !== '123456') return reply(route, 400, { message: 'Code is invalid' });
      state.signedIn = true; user.email = body.email; user.emailVerified = true;
      return reply(route, 201, { user });
    }
    if (path === '/api/auth/register/resend' && method === 'POST')
      return reply(route, 202, { message: 'Verification code sent' });
    if (path === '/api/auth/forgot-password' && method === 'POST')
      return reply(route, 200, { message: 'If this email has a password account, a reset link has been sent.' });
    if (path === '/api/auth/reset-password' && method === 'POST')
      return reply(route, 200, { message: 'Password updated.' });
    if (path === '/api/auth/logout' && method === 'POST') {
      state.signedIn = false;
      return reply(route, 200, { message: 'Signed out' });
    }
    if (!state.signedIn) return reply(route, 401, { message: 'Not signed in' });
    if (path === '/api/ai/policy' && method === 'GET') return reply(route, 200, { version: '2026-12-01', consent: state.consent });
    if (path === '/api/ai/policy/accept' && method === 'POST') {
      state.consent = { version: body.version, acceptedAt: new Date().toISOString() };
      return reply(route, 200, { version: '2026-12-01', consent: state.consent });
    }
    if (path === '/api/resumes' && method === 'GET') return reply(route, 200, { resumes: state.resumes });
    if (path === '/api/resumes' && method === 'POST') {
      const resume = { _id: `resume-${state.resumes.length + 1}`, name: 'uploaded.pdf', isDefault: !state.resumes.length,
        processingStatus: 'ready', mimeType: 'application/pdf', createdAt: new Date().toISOString() };
      state.resumes.push(resume); return reply(route, 201, { resume });
    }
    if (path.match(/^\/api\/resumes\/[^/]+$/) && method === 'PATCH') {
      const resume = state.resumes.find((item) => item._id === path.split('/')[3]);
      if (!resume) return reply(route, 404, { message: 'Resume not found' });
      if (body.isDefault) { state.resumes.forEach((item) => { item.isDefault = false; }); resume.isDefault = true; }
      if (body.name) resume.name = body.name;
      return reply(route, 200, { resume });
    }
    if (path.match(/^\/api\/resumes\/[^/]+\/retry$/) && method === 'POST') {
      const resume = state.resumes.find((item) => item._id === path.split('/')[3]); resume.processingStatus = 'ready';
      return reply(route, 200, { resume });
    }
    if (path.match(/^\/api\/resumes\/[^/]+$/) && method === 'DELETE') {
      state.resumes = state.resumes.filter((item) => item._id !== path.split('/')[3]); return reply(route, 200, { message: 'Resume deleted' });
    }
    if (path === '/api/cover-letters' && method === 'GET') return reply(route, 200, { coverLetters: state.coverLetters.map((letter) => ({ ...letter, application: state.applications.find((app) => app._id === letter.application) })) });
    if (path.match(/^\/api\/cover-letters\/[^/]+\/pdf$/) && method === 'GET')
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: Buffer.from('%PDF-1.4\nmock pdf') });
    if (path === '/api/ai/access' && method === 'GET') return reply(route, 200, { enabled: state.aiEnabled });
    if (path === '/api/ai/usage' && method === 'GET' && state.usageUnavailable) return reply(route, 503, { message: 'Usage unavailable' });
    if (path === '/api/ai/usage' && method === 'GET') return reply(route, 200, { credits: {
      allocated: 10, consumed: 10 - state.credits, reserved: 0, remaining: state.credits,
      renewsAt: '2027-01-01T00:00:00.000Z', generationCost: 1, regenerationCost: 1,
    } });
    if (path.match(/^\/api\/applications\/[^/]+\/cover-letters\/generate$/) && method === 'POST') {
      const applicationId = path.split('/')[3];
      const letter = { _id: `letter-${state.coverLetters.length + 1}`, application: applicationId,
        content: 'Dear Hiring Manager,\nMy React experience fits this role.', currentVersion: 1 };
      state.coverLetters.push(letter);
      state.credits -= 1;
      state.versions[letter._id] = [{ _id: `${letter._id}-version-1`, versionNumber: 1, content: letter.content, creationType: 'generated', createdAt: new Date().toISOString() }];
      return reply(route, 201, { coverLetterId: letter._id, version: 1, content: letter.content,
        usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } });
    }
    if (path.match(/^\/api\/applications\/[^/]+\/cover-letters$/) && method === 'GET')
      return reply(route, 200, { coverLetters: state.coverLetters.filter((letter) => letter.application === path.split('/')[3]) });
    if (path.startsWith('/api/cover-letters/')) {
      const id = path.split('/').at(-1);
      const letterId = path.split('/')[3];
      const letter = state.coverLetters.find((item) => item._id === letterId);
      if (!letter) return reply(route, 404, { message: 'Cover letter not found' });
      if (path.endsWith('/versions') && method === 'GET')
        return reply(route, 200, { versions: [...state.versions[letterId]].reverse() });
      if (path.includes('/versions/') && method === 'GET') {
        const version = state.versions[letterId].find((item) => item._id === id);
        return reply(route, version ? 200 : 404, version ? { version } : { message: 'Version not found' });
      }
      if (path.endsWith('/restore') && method === 'POST') {
        const source = state.versions[letterId].find((item) => item._id === path.split('/')[5]);
        letter.currentVersion += 1;
        letter.content = source.content;
        state.versions[letterId].push({ _id: `${letterId}-version-${letter.currentVersion}`,
          versionNumber: letter.currentVersion, content: letter.content, creationType: 'manually edited', createdAt: new Date().toISOString() });
        return reply(route, 200, { coverLetter: letter });
      }
      if (path.endsWith('/regenerate') && method === 'POST') {
        letter.currentVersion += 1;
        letter.content = 'Dear Hiring Manager,\nA shorter revised letter.';
        state.credits -= 1;
        state.versions[letterId].push({ _id: `${letterId}-version-${letter.currentVersion}`,
          versionNumber: letter.currentVersion, content: letter.content, creationType: 'generated', createdAt: new Date().toISOString() });
        return reply(route, 200, { coverLetterId: letterId, version: letter.currentVersion, content: letter.content,
          usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } });
      }
      if (method === 'PATCH') {
        if (body.baseVersion !== letter.currentVersion) return reply(route, 409, { message: 'This cover letter has a newer version' });
        letter.content = body.content; letter.currentVersion += 1;
        state.versions[letterId].push({ _id: `${letterId}-version-${letter.currentVersion}`,
          versionNumber: letter.currentVersion, content: letter.content, creationType: 'manually edited', createdAt: new Date().toISOString() });
        return reply(route, 200, { coverLetter: letter });
      }
      if (method === 'DELETE') { state.coverLetters = state.coverLetters.filter((item) => item._id !== id); return reply(route, 200, { message: 'Cover letter deleted' }); }
      return reply(route, 200, { coverLetter: letter });
    }
    if (path === '/api/auth/me' && method === 'PATCH') {
      user.name = body.name;
      return reply(route, 200, { user });
    }
    if (path === '/api/auth/password' && method === 'PATCH')
      return reply(route, 200, { user });
    if (path === '/api/auth/me' && method === 'DELETE') {
      if (body.password !== 'password123') return reply(route, 401, { message: 'Current password is incorrect' });
      state.applications = [];
      state.signedIn = false;
      return reply(route, 200, { message: 'Account deleted' });
    }
    if (path === '/api/applications' && method === 'GET')
      return reply(route, 200, { applications: state.applications, count: state.applications.length });
    if (path === '/api/applications' && method === 'POST') {
      const application = {
        ...body, _id: `app-${state.applications.length + 1}`,
        status: body.status || 'applied', position: state.applications.length,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      state.applications.push(application);
      return reply(route, 201, { application });
    }
    if (path === '/api/applications/reorder' && method === 'PATCH') {
      for (const item of body.items) {
        const application = state.applications.find((app) => app._id === item.id);
        if (application) Object.assign(application, { status: item.status, position: item.position });
      }
      return reply(route, 200, { message: 'Reordered' });
    }
    const id = path.split('/').at(-1);
    const application = state.applications.find((app) => app._id === id);
    if (!application) return reply(route, 404, { message: 'Application not found' });
    if (method === 'PATCH') {
      Object.assign(application, body, { updatedAt: new Date().toISOString() });
      return reply(route, 200, { application });
    }
    if (method === 'DELETE') {
      state.applications = state.applications.filter((app) => app._id !== id);
      return reply(route, 200, { message: 'Application deleted' });
    }
    return reply(route, 200, { application });
  });
  return state;
}

test('guest sees the landing page and reaches registration', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your next career move starts here.' })).toBeVisible();
  await page.getByRole('link', { name: 'Get started for free' }).first().click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('manual signup waits for a matching email code and has no resume field', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/register');
  await expect(page.getByLabel(/Resume/)).toHaveCount(0);
  await page.getByLabel('First name').fill('Test');
  await page.getByLabel('Last name').fill('User');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByLabel('Confirm password').fill('password123');
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(state.signedIn).toBe(false);
  await page.getByLabel('Verification code').fill('000000');
  await page.getByRole('button', { name: 'Verify and create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Code is invalid');
  expect(state.signedIn).toBe(false);
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify and create account' }).click();
  await expect(page).toHaveURL(/\/app$/);
  expect(state.signedIn).toBe(true);
});

test('legacy verification link submits its one-time token once', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/verify-email?token=' + 'a'.repeat(64));
  await expect(page.getByRole('status')).toContainText('Your email is verified');
  expect(state.verificationRequests).toBe(1);
});

test('public and protected pages render at phone, tablet, and desktop widths without page errors', async ({ page }) => {
  const state = await mockApi(page);
  const pageErrors = [];
  const failedRequests = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || '';
    if (request.url().startsWith('http://127.0.0.1:4173/') && !failure.includes('ERR_ABORTED'))
      failedRequests.push(`${request.url()}: ${failure}`);
  });
  const publicPages = [
    ['/', 'Your next career move starts here.'], ['/login', 'Welcome back'],
    ['/register', 'Create your account'], ['/forgot-password', 'Reset your password'],
    ['/reset-password', 'Choose a new password'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service'],
  ];
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const [path, heading] of publicPages) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    state.signedIn = true;
    for (const [path, heading] of [['/app', 'My applications'], ['/app/documents', 'My documents'], ['/app/settings', 'Account settings']]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    state.signedIn = false;
  }
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('login shows server and network failures without creating a session', async ({ page }) => {
  const state = await mockApi(page);
  await page.route('http://127.0.0.1:4173/api/auth/login', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Invalid email or password' }) }));
  await page.goto('/login');
  await page.getByLabel('Email address').fill('wrong@example.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
  expect(state.signedIn).toBe(false);
  await page.unroute('http://127.0.0.1:4173/api/auth/login');
  await page.route('http://127.0.0.1:4173/api/auth/login', (route) => route.abort('failed'));
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Cannot reach the server');
  expect(state.signedIn).toBe(false);
});

test('user creates, moves, searches, edits, and deletes an application', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My applications' })).toBeVisible();

  await page.getByRole('button', { name: /New application/ }).click();
  const form = page.getByRole('dialog', { name: 'New application' });
  await expect(form.getByLabel('Job URL *')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(form.getByRole('button', { name: 'Save application' })).toBeFocused();
  await expect(form.getByLabel('Status *')).toHaveValue('applied');
  await form.getByLabel('Job URL *').fill('https://example.com/job');
  await form.getByLabel('Job title *').fill('Product Designer');
  await form.getByLabel('Company name *').fill('Acme');
  await form.getByLabel('Location').fill('Kathmandu');
  await form.getByLabel('Application deadline *').fill('2026-12-31');
  await form.getByLabel('Notes').fill('Portfolio review next week');
  await form.getByRole('button', { name: 'Save application' }).click();
  const details = page.getByRole('dialog', { name: 'Product Designer' });
  await expect(details).toBeVisible();
  await expect(details.getByText('Portfolio review next week')).toBeVisible();
  await expect(state.applications[0].status).toBe('applied');
  await details.getByRole('button', { name: 'Close application details' }).click();

  const card = page.locator('.column[data-status="applied"] .card').first();
  const from = await card.boundingBox();
  const to = await page.locator('.column[data-status="interview"] .column-body').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 15, from.y + from.height / 2, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 45, { steps: 20 });
  await page.mouse.up();
  await expect(page.locator('.column[data-status="interview"] .card')).toContainText('Product Designer');
  await expect.poll(() => state.applications[0].status).toBe('interview');
  await page.reload();
  await expect(page.locator('.column[data-status="interview"] .card')).toContainText('Product Designer');

  await page.getByRole('searchbox', { name: 'Search applications' }).fill('missing company');
  await expect(page.locator('.card')).toHaveCount(0);
  await expect(page.getByText('No applications match')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search applications' }).fill('Acme');
  await expect(page.locator('.column[data-status="interview"] .card')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search applications' }).clear();

  await page.getByRole('button', { name: 'View Product Designer at Acme' }).click();
  await details.getByRole('button', { name: 'Edit application' }).click();
  await page.getByRole('dialog', { name: 'Edit application' }).getByLabel('Job title *').fill('Senior Product Designer');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog', { name: 'Senior Product Designer' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete application' }).click();
  await expect(page.locator('.card')).toHaveCount(0);
});

test('form and board remain usable on a phone', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /New application/ }).click();
  await expect(page.getByRole('dialog', { name: 'New application' }).getByLabel('Application deadline *')).toBeVisible();
});

test('account settings update the profile and password', async ({ page }) => {
  await mockApi(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Account menu for Test User' }).click();
  await page.getByRole('link', { name: 'Account settings' }).click();
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Updated Name');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name updated.')).toBeVisible();
  await page.getByLabel('Current password', { exact: true }).fill('password123');
  await page.getByLabel('New password', { exact: true }).fill('new-password123');
  await page.getByLabel('Confirm new password').fill('new-password123');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Password updated.')).toBeVisible();
  await page.getByRole('button', { name: 'Account menu for Updated Name' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('My Documents shows resumes and saved letters without a career profile', async ({ page }) => {
  const state = await mockApi(page);
  state.resumes.push({ _id: 'resume-1', name: 'sample.pdf', isDefault: true, processingStatus: 'ready', mimeType: 'application/pdf', createdAt: new Date().toISOString() });
  state.applications.push({ _id: 'app-1', role: 'Engineer', company: 'Acme' });
  state.coverLetters.push({ _id: 'letter-1', application: 'app-1', title: 'Engineer at Acme', content: 'Saved draft.', currentVersion: 1, updatedAt: new Date().toISOString() });
  state.versions['letter-1'] = [];
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('link', { name: 'My documents' }).click();
  await expect(page.getByRole('heading', { name: 'My documents' })).toBeVisible();
  await expect(page.getByText('sample.pdf')).toBeVisible();
  await page.getByRole('button', { name: /Cover Letters/ }).click();
  await expect(page.getByText('Engineer at Acme')).toBeVisible();
  await page.getByRole('button', { name: 'View / edit' }).click();
  await page.getByLabel('Letter content').fill('Updated draft.');
  await page.getByRole('button', { name: 'Save edits' }).click();
  await expect.poll(() => state.coverLetters[0].content).toBe('Updated draft.');
  await page.getByRole('button', { name: /Resumes/ }).click();
  page.once('dialog', (dialog) => dialog.accept('renamed.pdf'));
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByText('renamed.pdf')).toBeVisible();
  expect(state.resumes[0].name).toBe('renamed.pdf');
  await page.getByLabel('Upload resume').setInputFiles({ name: 'another.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-synthetic test data') });
  await expect(page.getByText('uploaded.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Set default' }).click();
  await expect.poll(() => state.resumes[1].isDefault).toBe(true);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('listitem').filter({ hasText: 'renamed.pdf' }).getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => state.resumes.length).toBe(1);
  await page.getByRole('button', { name: /Cover Letters/ }).click();
  await page.getByRole('link', { name: 'Open job' }).click();
  await expect(page.getByRole('dialog', { name: 'Engineer' })).toBeVisible();
});

test('restricted user generates, edits, copies and deletes a cover letter', async ({ page }) => {
  const state = await mockApi(page);
  state.aiEnabled = true;
  state.resumes.push({ _id: 'resume-1', name: 'sample.pdf', isDefault: true, processingStatus: 'ready', mimeType: 'application/pdf', createdAt: new Date().toISOString() });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /New application/ }).click();
  const form = page.getByRole('dialog', { name: 'New application' });
  await form.getByLabel('Job URL *').fill('https://example.com/job');
  await form.getByLabel('Job title *').fill('Engineer');
  await form.getByLabel('Company name *').fill('Acme');
  await form.getByLabel('Location').fill('Kathmandu');
  await form.getByLabel('Application deadline *').fill('2026-12-31');
  await form.getByRole('button', { name: 'Save application' }).click();
  await page.getByRole('button', { name: 'Generate cover letter' }).click();
  const workspace = page.getByRole('dialog', { name: 'Cover letter for Engineer' });
  await workspace.getByLabel('I understand and consent to this AI writing policy').check();
  await workspace.getByRole('button', { name: 'Continue' }).click();
  await expect(workspace.getByLabel('Company address or location')).toHaveValue('Kathmandu');
  await workspace.getByLabel('Job description (recommended)').fill('Build a platform');
  await workspace.getByRole('button', { name: 'Continue' }).click();
  await expect(workspace.getByRole('combobox', { name: 'Resume' })).toHaveValue('resume-1');
  await expect(workspace.getByLabel('Professional facts')).toHaveCount(0);
  await expect(workspace.getByLabel('Select resume file')).toBeHidden();
  const fileChooser = page.waitForEvent('filechooser');
  await workspace.getByRole('combobox', { name: 'Resume' }).selectOption('__upload__');
  await (await fileChooser).setFiles({ name: 'new.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-synthetic test data') });
  await expect(workspace.getByRole('combobox', { name: 'Resume' })).toHaveValue('resume-2');
  await workspace.getByRole('button', { name: 'Add optional details' }).click();
  await workspace.getByLabel('Professional facts').fill('I built React applications and collaborated with engineering teams to ship accessible interfaces.');
  await workspace.getByRole('button', { name: 'Continue' }).click();
  await workspace.getByLabel('Tone').selectOption('confident');
  await workspace.getByRole('button', { name: 'Generate cover letter' }).click();
  await expect(workspace.getByRole('textbox', { name: 'Cover letter', exact: true })).toHaveValue(/My React experience/);
  await workspace.getByRole('textbox', { name: 'Cover letter', exact: true }).fill('Edited cover letter.');
  page.once('dialog', (dialog) => dialog.dismiss());
  await workspace.getByRole('button', { name: 'Close cover letter' }).click();
  await expect(workspace).toBeVisible();
  await workspace.getByRole('button', { name: 'Save edits' }).click();
  await expect(workspace.getByText('Edits saved.')).toBeVisible();
  expect(state.coverLetters[0].content).toBe('Edited cover letter.');
  const [download] = await Promise.all([page.waitForEvent('download'), workspace.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('cover-letter-letter-1.pdf');
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe('%PDF-');
  expect(state.credits).toBe(9);
  await workspace.getByLabel('Revision instructions').fill('Make it shorter');
  await workspace.getByRole('button', { name: 'Refine letter', exact: true }).click();
  await expect(workspace.getByRole('textbox', { name: 'Cover letter', exact: true })).toHaveValue(/shorter revised letter/);
  await expect(workspace.getByText('8 of 10 credits available')).toBeVisible();
  expect(state.credits).toBe(8);
  state.credits = 0;
  await workspace.getByRole('button', { name: 'Close cover letter' }).click();
  await page.getByRole('button', { name: 'Generate cover letter' }).click();
  await workspace.getByRole('button', { name: 'Letter 1' }).click();
  await expect(workspace.getByRole('button', { name: 'Refine letter', exact: true })).toBeDisabled();
  await workspace.getByRole('textbox', { name: 'Cover letter', exact: true }).fill('Manual edit with no credits.');
  await workspace.getByRole('button', { name: 'Save edits' }).click();
  await expect(workspace.getByText('Edits saved.')).toBeVisible();
  expect(state.credits).toBe(0);
  await workspace.getByRole('button', { name: 'Copy cover letter' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Manual edit with no credits.');
  page.once('dialog', (dialog) => dialog.accept());
  await workspace.getByRole('button', { name: 'Delete cover letter' }).click();
  await expect(workspace.getByText('Cover letter deleted.')).toBeVisible();
  expect(state.coverLetters).toHaveLength(0);
});

test('saved letters remain editable and downloadable while AI is disabled', async ({ page }) => {
  const state = await mockApi(page);
  state.usageUnavailable = true;
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /New application/ }).click();
  const form = page.getByRole('dialog', { name: 'New application' });
  await form.getByLabel('Job URL *').fill('https://example.com/job');
  await form.getByLabel('Job title *').fill('Engineer');
  await form.getByLabel('Company name *').fill('Acme / Labs');
  await form.getByLabel('Application deadline *').fill('2026-12-31');
  await form.getByRole('button', { name: 'Save application' }).click();
  await expect(form).toBeHidden();
  state.coverLetters.push({ _id: 'letter-1', application: state.applications[0]._id,
    content: 'Saved draft.\n\nSecond paragraph.', currentVersion: 1 });
  state.versions['letter-1'] = [{ _id: 'letter-1-version-1', versionNumber: 1,
    content: state.coverLetters[0].content, creationType: 'generated', createdAt: new Date().toISOString() }];
  await page.getByRole('button', { name: 'Cover letters' }).click();
  const workspace = page.getByRole('dialog', { name: 'Cover letter for Engineer' });
  await expect(workspace.getByText('AI writing is unavailable for this account', { exact: false })).toBeVisible();
  await expect(workspace.getByText('10 of 10 credits available', { exact: false })).toHaveCount(0);
  await workspace.getByRole('button', { name: 'Letter 1' }).click();
  await workspace.getByRole('textbox', { name: 'Cover letter', exact: true }).fill('Edited while AI is off.\n\nनमस्ते विश्व');
  await workspace.getByRole('button', { name: 'Save edits' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), workspace.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('cover-letter-letter-1.pdf');
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe('%PDF-');
  expect(state.credits).toBe(10);
});

test('account deletion requires confirmation and signs the user out', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Account menu for Test User' }).click();
  await page.getByRole('link', { name: 'Account settings' }).click();
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeDisabled();
  await page.getByLabel('Confirm current password').fill('password123');
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(state.signedIn).toBe(false);
});

test('password recovery pages accept a reset request and a new password', async ({ page }) => {
  await mockApi(page);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.waitForLoadState('networkidle');
  const recoveryEmail = page.getByLabel('Email address');
  await recoveryEmail.fill('test@example.com');
  await expect(recoveryEmail).toHaveValue('test@example.com');
  const resetRequest = page.waitForResponse((response) => response.url().includes('/api/auth/forgot-password'));
  await page.getByRole('button', { name: 'Send reset link' }).click();
  expect((await resetRequest).status()).toBe(200);
  await expect(page.getByRole('status')).toContainText('reset link has been sent');

  await page.goto('/reset-password?email=test%40example.com&token=example-token');
  await page.getByLabel('New password', { exact: true }).fill('new-password123');
  await page.getByLabel('Confirm password').fill('new-password123');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('status')).toContainText('password has been updated');
});
