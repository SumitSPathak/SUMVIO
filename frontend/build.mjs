// Set the production runtime before Vite reads the API's development .env.
process.env.NODE_ENV = 'production';
const { build } = await import('vite');
await build();
