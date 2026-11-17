async page => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://127.0.0.1:5173/hero-review.html');
  await page.setViewportSize({ width: 1440, height: 900 });
  const results = [];
  for (const civ of ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO']) {
    await page.selectOption('#civilization', civ);
    const sources = new Set();
    for (let index = 0; index < 6; index++) {
      const row = page.locator('.hero-list-row:not(.tavern)').nth(index);
      await row.click();
      const source = await page.locator('.hero-portrait img').evaluate(async image => {
        await image.decode();
        return { url: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight };
      });
      if (!source.url.includes(`/${civ.toLowerCase()}/`) || !source.url.endsWith(`hero-${index + 1}-realistic-full.webp`)) throw new Error(`Wrong portrait ${civ} ${index}: ${source.url}`);
      if (source.width !== 416 || source.height !== 624) throw new Error(`Wrong portrait size: ${source.url}`);
      const thumbnail = await row.locator('img').evaluate(async image => {
        await image.decode();
        return image.currentSrc;
      });
      if (!thumbnail.endsWith(`/${civ.toLowerCase()}/units/portraits/hero-${index + 1}-realistic.webp`)) throw new Error(`Wrong roster portrait: ${thumbnail}`);
      sources.add(source.url);
    }
    if (sources.size !== 6) throw new Error(`Duplicate portraits: ${civ}`);
    await page.locator('.hero-list-row').first().click();
    await page.screenshot({ path: `/private/tmp/review-${civ.toLowerCase()}.png` });
    results.push({ civ, portraits: sources.size });
  }
  for (const name of ['Kho đồ', 'Binh lính', 'Thông số']) {
    await page.getByRole('button', { name, exact: true }).click();
    if (!(await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed') === 'true')) throw new Error(`Tab not selected: ${name}`);
    if (!(await page.getByRole('button', { name, exact: true }).evaluate(button => button === document.activeElement))) throw new Error(`Focus lost: ${name}`);
  }
  await page.locator('.hero-slot-tile').first().click();
  if (await page.locator('.hero-slot-tile').first().getAttribute('aria-expanded') !== 'true') throw new Error('Equipment chooser did not open');
  if (!await page.locator('.hero-chooser').isVisible()) throw new Error('Equipment chooser not visible');
  await page.locator('.hero-slot-tile').first().click();
  for (const width of [1440, 1024, 900, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await page.evaluate(() => {
      const window = document.querySelector('.hero-window').getBoundingClientRect();
      const doll = document.querySelector('.hero-doll');
      return { left: window.left, right: window.right, viewport: innerWidth,
        overflow: document.documentElement.scrollWidth > innerWidth,
        dollOverflow: doll.scrollWidth > doll.clientWidth + 1 };
    });
    if (geometry.left < 0 || geometry.right > width + 1 || geometry.overflow || geometry.dollOverflow) throw new Error(`Overflow at ${width}: ${JSON.stringify(geometry)}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.selectOption('#civilization', 'ROME');
  await page.locator('.hero-portrait img').evaluate(image => image.decode());
  await page.screenshot({ path: '/private/tmp/review-mobile.png' });

  await page.goto('http://127.0.0.1:5173/hero-review.html?view=tavern');
  const gradeColors = {
    white: 'rgb(240, 237, 230)',
    green: 'rgb(140, 219, 134)',
    blue: 'rgb(137, 189, 249)',
    purple: 'rgb(212, 164, 252)',
  };
  for (const [grade, expected] of Object.entries(gradeColors)) {
    const name = page.locator(`.hero-offer h4.rarity-${grade}`).first();
    const color = await name.evaluate(element => getComputedStyle(element).color);
    if (color !== expected) throw new Error(`Tavern name color for ${grade}: ${color}`);
  }
  await page.locator('.hero-offer-portrait img').evaluateAll(images => Promise.all(images.map(image => {
    image.loading = 'eager';
    return image.decode();
  })));
  if (errors.length) throw new Error(errors.join('\n'));
  return { results, viewports: [1440, 1024, 900, 768, 390, 320], equipmentChooser: 'passed', tabsAndKeyboardFocus: 'passed', tavernGradeColors: 'passed', errors };
}
