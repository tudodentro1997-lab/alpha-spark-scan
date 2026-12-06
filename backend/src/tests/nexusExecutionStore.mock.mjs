export function createMockReservationStore() {
  const records = new Map();
  const copy = value => structuredClone(value);
  const matches = (row, filter) => Object.entries(filter).every(([key, value]) =>
    value && typeof value === 'object' && '$in' in value ? value.$in.includes(row[key]) : row[key] === value);
  const store = {
    records, failCreate: false, failUpdate: false, failAck: false,
    async create(data) {
      if (store.failCreate) throw new Error('MOCK_DB_OFFLINE');
      if (records.has(data._id)) throw Object.assign(new Error('MOCK_DUPLICATE'), { code: 11000 });
      records.set(data._id, copy(data)); return copy(data);
    },
    async findOne(filter) { return copy([...records.values()].find(row => matches(row, filter)) || null); },
    async updateOne(filter, update) {
      if (store.failUpdate || (store.failAck && update.$set?.state === 'ACKNOWLEDGED')) throw new Error('MOCK_WRITE_FAILED');
      const row = [...records.values()].find(value => matches(value, filter));
      if (!row) return { modifiedCount: 0 };
      Object.assign(row, copy(update.$set)); return { modifiedCount: 1 };
    }
  };
  return store;
}
