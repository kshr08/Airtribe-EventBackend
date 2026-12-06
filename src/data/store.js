function createStore() {
  return {
    users: new Map(),
    usersByEmail: new Map(),
    events: new Map()
  };
}

module.exports = { createStore };
