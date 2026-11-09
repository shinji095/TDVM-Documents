async page => {
  const MINISTRY_OF = { build: 'interior', research: 'interior', army: 'military', heroes: 'military', world: 'war', guild: 'foreign', trade: 'foreign', religion: 'foreign' };
  const TAB_LABEL = { build: 'Công trình', army: 'Binh lính' };
  async function openMinistry(page, key, label) {
    await page.locator(`[data-ministry="${MINISTRY_OF[key]}"]`).click();
    await page.locator('.ministry-tab').filter({ hasText: new RegExp(`^${TAB_LABEL[key] ?? label}`) }).click();
  }
  async function openQuests(page) {
    if (await page.locator('.kingdom-rail.collapsed').count()) await page.locator('.rail-toggle').click();
    await page.locator('.rail-objective-open').click();
  }
  const errors = [], missing = [], apiRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400 && response.url().includes('/assets/')) missing.push(response.url()); });
  page.on('request', request => { if (request.url().includes('/api/v1/')) apiRequests.push(request.url()); });
  await page.goto('http://localhost:5173/interface-review.html');
  await page.setViewportSize({ width: 1440, height: 900 });
  const ready = () => page.waitForFunction(() => document.body.dataset.reviewReady === 'true');
  await ready();
  const definitions = [
    ['build', 'Công trình', true], ['research', 'Nghiên cứu', true], ['army', 'Quân đội', true],
    ['heroes', 'Anh hùng', true], ['trade', 'Thương nhân', true], ['religion', 'Tôn giáo', true],
    ['guild', 'Bang hội', true], ['world', 'Trại & Hang', true], ['quest', 'Nhiệm vụ', false], ['item', 'Túi đồ', false],
    ['age', 'age', false], ['profile', 'profile', false],
  ];
  async function openPanel(key, label, menu) {
    if (menu) {
      await openMinistry(page, key, label);
    } else if (key === 'quest') await openQuests(page);
    else if (key === 'age') await page.locator('.age-chip:not(.realm-chip)').click();
    else if (key === 'profile') await page.locator('.player-chip').click();
    else await page.getByRole('button', { name: label, exact: true }).click();
    const panel = page.locator(`[data-panel="${key}"]`);
    await panel.locator('h3').first().waitFor();
    await panel.locator('img').evaluateAll(images => Promise.all(images.map(image => { image.loading = 'eager'; return image.decode(); })));
    if (await panel.locator('.panel-error').count()) throw new Error(`Panel failed: ${key}: ${await panel.innerText()}`);
    return panel;
  }
  function assertGeometry(values, name) {
    if (values.left < -1 || values.right > values.viewport + 1 || values.bottom > values.height + 1 || values.overflow) throw new Error(`Layout error ${name}: ${JSON.stringify(values)}`);
  }
  async function geometry(panel) {
    return panel.evaluate(node => { const b = node.getBoundingClientRect(); return { left: b.left, right: b.right, bottom: b.bottom, viewport: innerWidth, height: innerHeight, overflow: node.scrollWidth > node.clientWidth + 1 }; });
  }
  const checked = [];
  for (const [key, label, menu] of definitions) {
    const panel = await openPanel(key, label, menu);
    assertGeometry(await geometry(panel), key + '-desktop');
    await page.screenshot({ animations: 'disabled', path: ['trade', 'research', 'guild'].includes(key) ? `docs/ui-preview/${key}-desktop.png` : `/private/tmp/civ-${key}-desktop.png` });
    await panel.locator('.side-panel-close').first().click();
    if (await panel.isVisible()) throw new Error(`Panel did not close: ${key}`);
    checked.push(key);
  }
  await openMinistry(page, 'army', 'Binh lính');
  await page.keyboard.press('Escape');
  if (await page.locator('.army-panel').isVisible() || await page.locator('.ministry-tabs').isVisible()) throw new Error('Escape did not close the ministry');

  await page.locator('.scene-btn[data-scene=world]').click();
  await page.locator('.world-terrain').evaluate(image => image.decode());
  await page.locator('.world-command-view').evaluate(view => view.classList.add('intel-open'));
  await page.locator('.world-legend').waitFor();
  await page.screenshot({ animations: 'disabled', path: 'docs/ui-preview/world-desktop.png' });
  await page.keyboard.press('Escape');
  if (await page.locator('.world-map-overlay').count()) throw new Error('World map did not close');

  await page.selectOption('#review-screen', 'login');
  await page.locator('.auth-card').waitFor();
  await page.screenshot({ animations: 'disabled', path: 'docs/ui-preview/login-desktop.png' });
  await page.getByLabel('Email', { exact: true }).fill('preview@example.invalid');
  await page.getByRole('button', { name: 'Đăng ký ngay', exact: true }).click();
  if (await page.getByLabel('Email', { exact: true }).inputValue() !== 'preview@example.invalid') throw new Error('Email lost when switching forms');
  if (await page.getByLabel('Mật khẩu', { exact: true }).getAttribute('autocomplete') !== 'new-password') throw new Error('Register password autocomplete incorrect');
  await page.locator('.text-button').click();
  await page.getByLabel('Mật khẩu', { exact: true }).fill('preview-only');
  await page.locator('button[type="submit"]').click();
  if (!await page.locator('.form-error.visible').isVisible()) throw new Error('Mock login error missing');
  if (await page.getByLabel('Email', { exact: true }).inputValue() !== 'preview@example.invalid') throw new Error('Email lost on error');

  await page.selectOption('#review-screen', 'civilizations');
  await page.locator('.civ-card').first().waitFor();
  if (await page.locator('.civ-card').count() !== 4) throw new Error('Civilizations missing');
  await page.locator('.civ-card img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await page.locator('[data-civilization="ROME"]').click();
  if (await page.locator('.civ-select-error').count()) throw new Error('Faction choice submitted before confirmation');
  await page.screenshot({ animations: 'disabled', path: 'docs/ui-preview/civilizations-desktop.png' });
  await page.locator('.civ-confirm').click();
  if (!await page.locator('.civ-select-error').isVisible()) throw new Error('Preview mutation guard missing');

  await page.selectOption('#review-screen', 'battle');
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.keyboard.press('Tab');
  if (!await dialog.evaluate(node => node.contains(document.activeElement))) throw new Error('Battle dialog focus escaped');
  await page.screenshot({ animations: 'disabled', path: 'docs/ui-preview/battle-desktop.png' });
  await page.keyboard.press('Escape');
  await ready();

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const definition of definitions) {
      const panel = await openPanel(...definition);
      assertGeometry(await geometry(panel), `${definition[0]}-${width}`);
      await panel.locator('.side-panel-close').first().click();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.selectOption('#review-screen', 'login');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ animations: 'disabled', path: 'docs/ui-preview/login-mobile.png' });
  for (const view of ['login', 'civilizations', 'battle']) {
    await page.selectOption('#review-screen', view);
    await page.locator(view === 'login' ? '.auth-card' : view === 'civilizations' ? '.civ-card' : '.modal-box').first().waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (overflow) throw new Error(`Page overflow: ${view}`);
  }
  await page.selectOption('#review-screen', 'city'); await ready();
  for (const mode of ['empty', 'error']) {
    await page.selectOption('#review-state', mode); await ready();
    await openMinistry(page, 'trade', 'Thương nhân');
    const expected = mode === 'empty' ? '.trade-panel .empty-state' : '.trade-panel .panel-error';
    await page.locator(expected).waitFor();
  }
  await page.selectOption('#review-state', 'ready'); await ready();
  await page.setViewportSize({ width: 1440, height: 900 });
  if (errors.length || missing.length || apiRequests.length) throw new Error(JSON.stringify({ errors, missing, apiRequests }));
  return { panels: checked, panelWidths: [1440, 1024, 768, 390, 320], screens: ['city', 'login', 'civilizations', 'battle', 'world'], states: ['ready', 'empty', 'error'], backendRequests: apiRequests.length, errors, missing };
}
