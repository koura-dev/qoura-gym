const mockStorage = new Map();
module.exports = {
  getItem: async (key) => mockStorage.get(key) ?? null,
  setItem: async (key, value) => { mockStorage.set(key, value); },
  removeItem: async (key) => { mockStorage.delete(key); },
  clear: async () => { mockStorage.clear(); },
  _mockStorage: mockStorage,
};