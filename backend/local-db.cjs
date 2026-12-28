const env = require('dotenv').parse(require('fs').readFileSync('.env.local'));
for (const [key, name] of [
  ['DATABASE_URL', 'sumvio_dev'],
  ['TEST_DATABASE_URL', 'sumvio_test'],
]) {
  const url = new URL(env[key]);
  if (url.host !== '127.0.0.1:55438' || url.pathname !== '/' + name || url.search)
    throw Error('Expected isolated local database');
  require('child_process').execFileSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', 'backend/prisma/schema.prisma'],
    { env: { ...process.env, DATABASE_URL: url.href, DIRECT_URL: url.href }, stdio: 'pipe' },
  );
  console.log(name, 'migrated');
}
