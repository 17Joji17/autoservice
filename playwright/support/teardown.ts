export default async function teardown() {
  // Graceful shutdown lets Go's test cleanup remove the temporary DB schema.
  // A failure is visible: a leaked fixture should not be silently ignored.
  const response = await fetch('http://127.0.0.1:18080/__test/shutdown', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 204) throw new Error(`Fixture shutdown: HTTP ${response.status}`);
}
