async page => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://127.0.0.1:5173/soldier-review.html');
  await page.setViewportSize({ width: 1440, height: 900 });
  const unique = new Set();
  const results = [];
  for (const civ of ['ROME', 'EGYPT', 'PERSIA', 'ZHONGGUO']) {
    await page.selectOption('#civilization', civ);
    let portraits = 0;
    for (const line of ['foot', 'pike', 'archer', 'cavalry', 'special', 'siege']) {
      const button = page.locator(`[data-army-focus="line-${line}"]`);
      await button.click();
      if (await button.getAttribute('aria-pressed') !== 'true') throw new Error(`Line not selected: ${civ}/${line}`);
      if (!await button.evaluate(node => node === document.activeElement)) throw new Error(`Focus lost: ${civ}/${line}`);
      const images = await page.locator('.unit-frame img').evaluateAll(async images => {
        await Promise.all(images.map(image => image.decode()));
        return images.map(image => ({ url: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight }));
      });
      if (images.length !== (['special', 'siege'].includes(line) ? 2 : 4)) throw new Error(`Missing units: ${civ}/${line}`);
      for (const image of images) {
        if (!image.url.includes(`/${civ.toLowerCase()}/`)) throw new Error(`Wrong civilization: ${image.url}`);
        if (line !== 'siege') {
          if (!image.url.endsWith('-realistic.webp') || image.width !== 320 || image.height !== 320) throw new Error(`Invalid soldier portrait: ${JSON.stringify(image)}`);
          unique.add(image.url);
          portraits++;
        } else if (!image.url.endsWith('-realistic.webp') || image.width !== 384 || image.height !== 384) throw new Error('Invalid realistic siege portrait');
      }
      if (line === 'special' || (line === 'foot' && civ === 'ROME')) await page.screenshot({ path: `/private/tmp/review-${civ.toLowerCase()}-${line}.png` });
    }
    results.push({ civilization: civ, portraits });
  }
  if (unique.size !== 72) throw new Error(`Expected 72 unique portraits, got ${unique.size}`);

  await page.selectOption('#civilization', 'ROME');
  await page.locator('.unit-action input').first().fill('23');
  await page.locator('[data-army-focus="line-pike"]').click();
  await page.locator('[data-army-focus="line-foot"]').focus();
  await page.locator('[data-army-focus="line-foot"]').press('Enter');
  if (await page.locator('.unit-action input').first().inputValue() !== '23') throw new Error('Typed training quantity lost across troop tabs');

  await page.selectOption('#review-state', 'locked');
  if (await page.locator('.unit-card.locked').count() !== 2) throw new Error('Locked ranks missing');
  if (await page.locator('.unit-card.locked .requirement-list').count() !== 2) throw new Error('Unlock requirements missing');
  await page.selectOption('#review-state', 'training');
  if (!await page.locator('.queue-banner').isVisible()) throw new Error('Training banner missing');
  await page.selectOption('#review-state', 'empty');
  if (await page.locator('.unit-count').count() !== 0) throw new Error('Unowned units incorrectly show quantities');
  if (await page.locator('.unit-card').count() !== 4) throw new Error('Training catalog disappeared when army is empty');
  await page.selectOption('#review-state', 'ready');

  const routing = await page.evaluate(async () => {
    const { portraitUrl, applyPortrait, loadUnitArt } = await import('/src/game/art/unit-art.ts');
    const { techArt } = await import('/src/ui/art.ts');
    const art = 'archer-t4';
    const sameResearchPortrait = techArt({ code: 'BOWYER', art }) === portraitUrl(art);
    const box = document.createElement('div');
    const unit = (await loadUnitArt('ROME')).find(unit => unit.id === art);
    applyPortrait(box, 'ROME', unit, 170);
    return { sameResearchPortrait, gallery: box.style.backgroundImage, hero: portraitUrl('hero-1-realistic-full', 'webp'), siege: portraitUrl('siege-1') };
  });
  if (!routing.sameResearchPortrait || !routing.gallery.includes('archer-t4-realistic.webp') || !routing.hero.endsWith('hero-1-realistic-full.webp') || !routing.siege.endsWith('siege-1-realistic.webp')) throw new Error(`Shared art consumer regression: ${JSON.stringify(routing)}`);

  for (const width of [1440, 1024, 900, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await page.evaluate(() => {
      const panel = document.querySelector('.army-panel').getBoundingClientRect();
      return { left: panel.left, right: panel.right, viewport: innerWidth, pageOverflow: document.documentElement.scrollWidth > innerWidth,
        overflowingCards: [...document.querySelectorAll('.unit-card')].some(card => card.scrollWidth > card.clientWidth + 1) };
    });
    if (geometry.left < 0 || geometry.right > width + 1 || geometry.pageOverflow || geometry.overflowingCards) throw new Error(`Layout overflow at ${width}: ${JSON.stringify(geometry)}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ path: '/private/tmp/review-mobile.png' });
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  if (await page.locator('.army-panel').isVisible()) throw new Error('Close failed');
  if (!await page.locator('#reopen').evaluate(node => node === document.activeElement)) throw new Error('Close did not restore focus');
  await page.getByRole('button', { name: 'Mở quân đội', exact: true }).click();
  if (!await page.locator('.army-panel').isVisible()) throw new Error('Reopen failed');

  // Remove only review-page overrides to verify the real in-game anchored panel at narrow widths.
  await page.evaluate(() => [...document.head.querySelectorAll('style')].find(style => style.textContent.includes('.review-controls'))?.remove());
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const rect = await page.locator('.army-panel').boundingBox();
    if (!rect || rect.x < 0 || rect.x + rect.width > width + 1) throw new Error(`Game panel outside viewport at ${width}`);
  }
  await page.goto('http://127.0.0.1:5173/soldier-review.html');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.unit-frame img').first().evaluate(image => image.decode());
  if (errors.length) throw new Error(errors.join('\n'));
  return { results, uniquePortraits: unique.size, siegePortraits: 8, viewports: [1440, 1024, 900, 768, 390, 320],
    trainingQuantityPersistence: 'passed', states: ['ready', 'locked', 'training', 'empty'], keyboardFocus: 'passed', sharedArtConsumers: 'passed', errors };
}
