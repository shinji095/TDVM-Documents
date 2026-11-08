async page => {
  await page.goto('http://localhost:5173/interface-review.html');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addScriptTag({ path: '/private/tmp/civ-axe/axe.min.js' });
  await page.waitForFunction(() => document.body.dataset.reviewReady === 'true');
  const reports = [];
  const scan = async name => {
    const report = await page.evaluate(async () => {
      const result = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } });
      return result.violations.map(rule => ({ id: rule.id, impact: rule.impact, nodes: rule.nodes.map(node => ({ target: node.target, summary: node.failureSummary })) }));
    });
    reports.push({ name, violations: report });
  };
  await scan('city');
  for (const [key, text] of [['research', 'Nghiên cứu'], ['army', 'Quân đội'], ['heroes', 'Anh hùng'], ['trade', 'Thương nhân'], ['religion', 'Tôn giáo'], ['guild', 'Bang hội'], ['world', 'Trại & Hang']]) {
    await page.getByRole('button', { name: 'Quản lý', exact: true }).click();
    await page.locator('.quick-menu-tile').filter({ hasText: text }).click();
    const panel = page.locator(`[data-panel="${key}"]`);
    await panel.locator('h3').waitFor();
    await scan(key);
    await panel.locator('.side-panel-close').click();
  }
  for (const [key, text] of [['build', 'Xây dựng'], ['quest', 'Nhiệm vụ'], ['item', 'Túi đồ']]) {
    await page.getByRole('button', { name: text, exact: true }).click();
    await page.locator(`[data-panel="${key}"] h3`).waitFor();
    await scan(key);
    await page.locator(`[data-panel="${key}"] .side-panel-close`).click();
  }
  for (const [key, selector] of [['age', '.age-chip:not(.realm-chip)'], ['profile', '.player-chip']]) {
    await page.locator(selector).click(); await page.locator(`[data-panel="${key}"] h3`).waitFor();
    await scan(key); await page.locator(`[data-panel="${key}"] .side-panel-close`).click();
  }
  await page.getByRole('button', { name: 'Bản đồ', exact: true }).click();
  await page.locator('.world-legend').waitFor(); await scan('world-map');
  await page.locator('.world-layer-controls summary').click();
  await page.locator('.world-atlas summary').click();
  await scan('world-map-controls');
  await page.setViewportSize({ width: 390, height: 844 });
  await scan('world-map-mobile-controls');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');
  for (const screen of ['login', 'civilizations', 'battle']) {
    await page.selectOption('#review-screen', screen);
    await page.locator(screen === 'login' ? '.auth-card' : screen === 'civilizations' ? '.civ-card' : '.modal-box').first().waitFor();
    await scan(screen);
  }
  return reports;
}
