import { test, expect } from '@playwright/test';

async function mockApi(page) {
  const state = { signedIn: false, applications: [], careerProfile: {} };
  const user = { id: 'user-1', name: 'Test User', email: 'test@example.com', provider: 'password' };
  const reply = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

  await page.route('http://127.0.0.1:4173/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = request.postDataJSON?.() || {};

    if (path === '/api/auth/me' && method === 'GET')
      return reply(route, state.signedIn ? 200 : 401, state.signedIn ? { user } : { message: 'Not signed in' });
    if (path === '/api/auth/login' && method === 'POST') {
      state.signedIn = true;
      return reply(route, 200, { user });
    }
    if (path === '/api/auth/register' && method === 'POST') {
      state.signedIn = true;
      return reply(route, 201, { user });
    }
    if (path === '/api/auth/forgot-password' && method === 'POST')
      return reply(route, 200, { message: 'If this email has a password account, a reset link has been sent.' });
    if (path === '/api/auth/reset-password' && method === 'POST')
      return reply(route, 200, { message: 'Password updated.' });
    if (path === '/api/auth/logout' && method === 'POST') {
      state.signedIn = false;
      return reply(route, 200, { message: 'Signed out' });
    }
    if (!state.signedIn) return reply(route, 401, { message: 'Not signed in' });
    if (path === '/api/career-profile' && method === 'GET')
      return reply(route, 200, { profile: { fullName: user.name, email: user.email, ...state.careerProfile } });
    if (path === '/api/career-profile' && method === 'PATCH') {
      Object.assign(state.careerProfile, body);
      return reply(route, 200, { profile: { fullName: user.name, email: user.email, ...state.careerProfile } });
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

test('user creates, moves, searches, edits, and deletes an application', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My applications' })).toBeVisible();

  await page.getByRole('button', { name: /New application/ }).click();
  const form = page.getByRole('dialog', { name: 'New application' });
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

test('career profile saves and clears optional information', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('link', { name: 'Career profile' }).click();
  await expect(page.getByRole('heading', { name: 'Career profile' })).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveValue('Test User');
  await expect(page.getByLabel('Email')).toHaveValue('test@example.com');
  await page.getByLabel('Professional summary').fill('Platform engineer');
  await page.getByLabel('Portfolio URL').fill('https://example.com');
  await page.getByRole('button', { name: 'Save career profile' }).click();
  await expect(page.getByRole('status')).toContainText('Career profile saved.');
  expect(state.careerProfile.professionalSummary).toBe('Platform engineer');
  await page.reload();
  await expect(page.getByLabel('Professional summary')).toHaveValue('Platform engineer');
  await page.getByLabel('Professional summary').clear();
  await page.getByRole('button', { name: 'Save career profile' }).click();
  await expect(page.getByRole('status')).toContainText('Career profile saved.');
  expect(state.careerProfile.professionalSummary).toBe('');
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
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('reset link has been sent');

  await page.goto('/reset-password?email=test%40example.com&token=example-token');
  await page.getByLabel('New password', { exact: true }).fill('new-password123');
  await page.getByLabel('Confirm password').fill('new-password123');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('status')).toContainText('password has been updated');
});
