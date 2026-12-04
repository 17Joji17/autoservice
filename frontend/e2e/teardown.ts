export default async function teardown() {
  // Stop the fixture gracefully so its temporary PostgreSQL schema is removed.
  await fetch('http://127.0.0.1:18080/__test/shutdown', { method: 'POST' }).catch(() => undefined);
}
