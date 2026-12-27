// Browser launcher for tests: launch('webkit'|'chromium') from the project's own runtime.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= root + '.runtime/browsers';
const pw = createRequire(import.meta.url)(root + '.runtime/playwright-core');
export const devices = pw.devices;
export const launch = (name = 'webkit') => pw[name].launch(
  name === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
