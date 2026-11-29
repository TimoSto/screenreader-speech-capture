import { speak } from '../../support/voice.js';
import { expect, test } from '../fixtures.js';

test('the monitor shows what the screen reader says', async ({ page, bridge }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Monitor · Speech Capture');
  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByText('No speech yet')).toBeVisible();

  await speak(bridge.tcpPort, ['Submit, button'], { voice: 'e2e' });

  await expect(log.getByRole('cell', { name: 'Submit, button' })).toBeVisible();
});
