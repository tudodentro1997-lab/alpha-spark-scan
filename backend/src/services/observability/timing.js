export async function measureAsync(task, record) {
  const startedAt = Date.now();
  try {
    const value = await task();
    record?.({ result: 'success', durationMs: Date.now() - startedAt });
    return value;
  } catch (error) {
    record?.({ result: 'error', durationMs: Date.now() - startedAt, error });
    throw error;
  }
}
