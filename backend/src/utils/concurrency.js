export async function limitConcurrency(limit, items, asyncFn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array(limit).fill().map(async () => {
    while (index < items.length) {
      const currentIndex = index++;
      results[currentIndex] = await asyncFn(items[currentIndex], currentIndex);
    }
  });
  await Promise.all(workers);
  return results;
}
