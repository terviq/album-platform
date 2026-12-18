import { checkImageRuntime } from './jobs/photos/probe.js';

await checkImageRuntime();
console.log('Worker · Sharp WebP OK');
