// 시험용 AsyncStorage: 메모리에 둔다. 시험이 store 를 직접 채우고 비운다
export const store = new Map();

const AsyncStorage = {
  async getItem(key) {
    return store.has(key) ? store.get(key) : null;
  },
  async setItem(key, value) {
    store.set(key, String(value));
  },
  async removeItem(key) {
    store.delete(key);
  },
};

export default AsyncStorage;
