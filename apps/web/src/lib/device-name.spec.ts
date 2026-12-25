import { expect, it } from 'vitest';
import { deviceName } from './device-name';

it.each([
  ['Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile Safari/537.36', 'Celular Android'],
  ['Mozilla/5.0 (Linux; Android 16; SM-X710) Chrome/143.0 Safari/537.36', 'Tablet Android'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Mobile/15E148 Safari/604.1', 'iPhone'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0', 'Computador com Windows'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 'Mac'],
  ['Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0', 'Computador'],
])('%s', (userAgent, name) => {
  expect(deviceName(userAgent)).toBe(name);
});
