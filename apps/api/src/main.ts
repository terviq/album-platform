import { createApi } from './bootstrap.js';

const app = await createApi();
app.enableShutdownHooks();
await app.listen(3000, '127.0.0.1');
