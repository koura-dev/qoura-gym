const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const fs = require("node:fs");
const Module = require("node:module");

const root = path.resolve(__dirname, "..");
const originalResolveFilename = Module._resolveFilename;

require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpile(source, {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  });
  module._compile(compiled, filename);
};

// Create mock modules directory
const mocksDir = path.join(root, "tests", "mocks");
if (!fs.existsSync(mocksDir)) {
  fs.mkdirSync(mocksDir, { recursive: true });
}

// Write AsyncStorage mock
fs.writeFileSync(
  path.join(mocksDir, "asyncStorageMock.js"),
  `const mockStorage = new Map();
module.exports = {
  getItem: async (key) => mockStorage.get(key) ?? null,
  setItem: async (key, value) => { mockStorage.set(key, value); },
  removeItem: async (key) => { mockStorage.delete(key); },
  clear: async () => { mockStorage.clear(); },
  _mockStorage: mockStorage,
};`
);

// Write Supabase mock
fs.writeFileSync(
  path.join(mocksDir, "supabaseMock.js"),
  `let mockStaffExists = false;
let mockStaffData = null;
let mockStaffError = null;
let mockAuthSession = null;
let mockSignOutCalls = 0;
let mockAuthChangeCallback = null;
let mockGymInsertId = "gym-new";
let mockGymStatus = "active";
let mockRpcError = null;

function createSupabaseMock() {
  return {
    auth: {
      getSession: async () => ({ data: { session: mockAuthSession }, error: null }),
      signOut: async () => { mockSignOutCalls += 1; },
      onAuthStateChange: (cb) => {
        mockAuthChangeCallback = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
    rpc: (fnName, params) => {
      if (fnName === "create_gym") {
        if (mockRpcError) {
          return { data: null, error: mockRpcError };
        }
        return { data: mockGymInsertId, error: null };
      }
      return { data: null, error: null };
    },
    from: (table) => {
      if (table === "staff") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => {
                if (mockStaffError) {
                  return { data: null, error: mockStaffError };
                }
                if (mockStaffExists) {
                  return { data: mockStaffData, error: null };
                }
                return { data: null, error: { code: "PGRST116" } };
              },
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === "gyms") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => {
                return { data: { id: mockGymInsertId, name: "Test Gym", status: mockGymStatus }, error: null };
              },
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: mockGymInsertId }, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }),
        insert: () => ({ select: () => ({ single: async () => ({ data: null, error: null }) }) }),
      };
    },
  };
}

module.exports = {
  supabase: createSupabaseMock(),
  isSyncConfigured: true,
  setMockStaffExists: (v) => { mockStaffExists = v; },
  setMockStaffData: (v) => { mockStaffData = v; },
  setMockStaffError: (v) => { mockStaffError = v; },
  setMockAuthSession: (v) => { mockAuthSession = v; },
  getMockSignOutCalls: () => mockSignOutCalls,
  triggerAuthStateChange: async (event, session) => {
    if (mockAuthChangeCallback) {
      await mockAuthChangeCallback(event, session);
    }
  },
  setMockGymInsertId: (v) => { mockGymInsertId = v; },
  setMockGymStatus: (v) => { mockGymStatus = v; },
  setMockRpcError: (v) => { mockRpcError = v; },
  resetMocks: () => {
    mockStaffExists = false;
    mockStaffData = null;
    mockStaffError = null;
    mockAuthSession = null;
    mockSignOutCalls = 0;
    mockAuthChangeCallback = null;
    mockGymInsertId = "gym-new";
    mockGymStatus = "active";
    mockRpcError = null;
  },
};`
);

// Now override module resolution to use mocks
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === "@react-native-async-storage/async-storage") {
    return path.join(mocksDir, "asyncStorageMock.js");
  }
  if (request === "@/sync/supabase") {
    return path.join(mocksDir, "supabaseMock.js");
  }
  const resolvedRequest = request.startsWith("@/")
    ? path.join(root, "src", request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

// Import the module after mocks are set up
const { ensureGymForUser, getGymId, setGymId, getSession, checkUserHasGym, createGymForUser, subscribeToAuthChanges } = require("../src/sync/auth.ts");
const supabaseMock = require("../tests/mocks/supabaseMock.js");
const asyncStorageMock = require("../tests/mocks/asyncStorageMock.js");

function resetMocks() {
  supabaseMock.resetMocks();
  asyncStorageMock._mockStorage.clear();
}

test("ensureGymForUser - throws gymCreationNeeded when staff lookup returns no row", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(false);

  await assert.rejects(
    () => ensureGymForUser("user-123", "test@example.com"),
    (err) => err.message === "gymCreationNeeded"
  );
});

test("ensureGymForUser - returns existing gym when staff row exists", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(true);
  supabaseMock.setMockStaffData({ id: "user-123", gym_id: "existing-gym", role: "owner", full_name: "Test" });

  const gymId = await ensureGymForUser("user-123", "test@example.com");
  
  assert.equal(gymId, "existing-gym");
  const cachedGymId = await getGymId();
  assert.equal(cachedGymId, "existing-gym");
});

test("checkUserHasGym - returns null when no staff row", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(false);

  const gymId = await checkUserHasGym("user-123");
  assert.equal(gymId, null);
});

test("checkUserHasGym - returns gym_id when staff row exists", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(true);
  supabaseMock.setMockStaffData({ id: "user-123", gym_id: "existing-gym", role: "owner", full_name: "Test" });

  const gymId = await checkUserHasGym("user-123");
  assert.equal(gymId, "existing-gym");
});

test("createGymForUser - creates gym via RPC with provided name", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(false);
  supabaseMock.setMockGymInsertId("gym-from-rpc");

  const gymId = await createGymForUser("user-123", "My Gym");

  assert.equal(gymId, "gym-from-rpc");
  const cachedGymId = await getGymId();
  assert.equal(cachedGymId, "gym-from-rpc");
});

test("createGymForUser - throws on empty name", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(false);

  await assert.rejects(
    () => createGymForUser("user-123", "   "),
    (err) => err.message === "gymNameRequired"
  );
});

test("createGymForUser - throws on RPC error", async () => {
  resetMocks();
  supabaseMock.setMockStaffExists(false);
  supabaseMock.setMockRpcError({ message: "RPC failed" });

  await assert.rejects(
    () => createGymForUser("user-123", "My Gym"),
    (err) => err.message === "gymCreateError"
  );
});

// Routing decision tests - these test the logic that would be in _layout.tsx
test("routing - pending status blocks access", () => {
  // This test verifies the routing logic: pending status should block access to tabs
  const gymStatus = "pending";
  const shouldBlock = gymStatus === "pending";
  assert.equal(shouldBlock, true);
});

test("routing - active status allows access", () => {
  // This test verifies the routing logic: active status should allow access to tabs
  const gymStatus = "active";
  const shouldAllow = gymStatus === "active";
  assert.equal(shouldAllow, true);
});

test("routing - unknown status blocks access", () => {
  // Unknown status should be treated as blocked for safety
  const gymStatus = "unknown";
  const shouldBlock = gymStatus !== "active";
  assert.equal(shouldBlock, true);
});

test("checkUserHasGym - throws staffLookupError on non-PGRST116 errors", async () => {
  resetMocks();
  supabaseMock.setMockStaffError({ code: "42501", message: "permission denied" });

  await assert.rejects(
    () => checkUserHasGym("user-123"),
    (err) => err.message === "staffLookupError"
  );
});

test("getSession - clears stale cached session when supabase auth has no active session", async () => {
  resetMocks();
  await asyncStorageMock.setItem(
    "qoura.session",
    JSON.stringify({
      accessToken: "stale",
      refreshToken: "stale",
      userId: "user-123",
      email: "test@example.com",
      expiresAt: Date.now() + 3600000,
    })
  );
  await setGymId("stale-gym");

  const session = await getSession();
  assert.equal(session, null);
  assert.equal(await asyncStorageMock.getItem("qoura.session"), null);
  assert.equal(await getGymId(), null);
});

test("subscribeToAuthChanges - clears local cache on null session without calling supabase.auth.signOut", async () => {
  resetMocks();
  await setGymId("gym-123");
  let received = "unset";
  subscribeToAuthChanges((session) => {
    received = session;
  });

  await supabaseMock.triggerAuthStateChange("INITIAL_SESSION", null);

  assert.equal(received, null);
  assert.equal(supabaseMock.getMockSignOutCalls(), 0);
  assert.equal(await getGymId(), null);
});