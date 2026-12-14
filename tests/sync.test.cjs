const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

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

const asyncStorageMap = new Map();
const asyncStorageStub = {
  getItem: async (key) => asyncStorageMap.get(key) ?? null,
  setItem: async (key, value) => {
    asyncStorageMap.set(key, value);
  },
  removeItem: async (key) => {
    asyncStorageMap.delete(key);
  },
  clear: async () => {
    asyncStorageMap.clear();
  },
};

let mockUserId = "user-a";
let mockGymRow = { id: "gym-uuid-a", name: "Gym A", status: "active" };
let mockRemoteRecords = [];
let mockUpsertCalls = [];
let mockFailUpsert = false;

function createRecordsQuery() {
  let filters = {};
  let gtSeq = 0;

  const query = {
    select: () => query,
    eq: (col, val) => {
      filters[col] = val;
      return query;
    },
    gt: (_col, val) => {
      gtSeq = val;
      return query;
    },
    order: () => query,
    range: async (from, to) => {
      const matched = mockRemoteRecords
        .filter((r) => (!filters.owner_id || r.owner_id === filters.owner_id) && r.server_seq > gtSeq)
        .sort((a, b) => a.server_seq - b.server_seq)
        .slice(from, to + 1);
      return { data: matched, error: null };
    },
    upsert: (rows) => {
      mockUpsertCalls.push(rows);
      return {
        select: async () => {
          if (mockFailUpsert) {
            return { data: null, error: { message: "network error" } };
          }
          const stamped = [];
          for (const row of rows) {
            const nextSeq =
              mockRemoteRecords.reduce((max, r) => Math.max(max, r.server_seq), 0) + 1;
            const idx = mockRemoteRecords.findIndex(
              (r) => r.owner_id === row.owner_id && r.kind === row.kind && r.id === row.id,
            );
            const record = { ...row, server_seq: nextSeq };
            if (idx >= 0) {
              mockRemoteRecords[idx] = record;
            } else {
              mockRemoteRecords.push(record);
            }
            stamped.push({ server_seq: nextSeq });
          }
          return { data: stamped, error: null };
        },
      };
    },
  };
  return query;
}

const supabaseStub = {
  isSyncConfigured: true,
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: mockUserId ? { user: { id: mockUserId } } : null },
        error: null,
      }),
    },
    from: (table) => {
      if (table === "gyms") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({ data: mockGymRow, error: null }),
            }),
          }),
        };
      }
      if (table === "staff") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: mockGymRow ? { id: mockUserId, gym_id: mockGymRow.id, role: "owner", full_name: "" } : null,
                error: mockGymRow ? null : { code: "PGRST116" },
              }),
            }),
          }),
        };
      }
      if (table === "records") {
        return createRecordsQuery();
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  },
};

const syncMocksDir = path.join(root, "tests", "mocks");
if (!fs.existsSync(syncMocksDir)) {
  fs.mkdirSync(syncMocksDir, { recursive: true });
}

const stubStoragePath = path.join(syncMocksDir, "syncAsyncStorageMock.cjs");
const stubSupabasePath = path.join(syncMocksDir, "syncSupabaseMock.cjs");

global.__qouraSyncTestState = {
  asyncStorageStub,
  supabaseStub,
};

fs.writeFileSync(stubStoragePath, "module.exports = global.__qouraSyncTestState.asyncStorageStub;\n");
fs.writeFileSync(stubSupabasePath, "module.exports = global.__qouraSyncTestState.supabaseStub;\n");

Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === "@react-native-async-storage/async-storage") {
    return stubStoragePath;
  }
  if (request === "@/sync/supabase") {
    return stubSupabasePath;
  }
  const resolvedRequest = request.startsWith("@/")
    ? path.join(root, "src", request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

const { runSync } = require("../src/sync/syncEngine.ts");
const { createInitialData } = require("../src/data/seed/initialData.ts");

function resetState() {
  asyncStorageMap.clear();
  mockUserId = "user-a";
  mockGymRow = { id: "gym-uuid-a", name: "Gym A", status: "active" };
  mockRemoteRecords = [];
  mockUpsertCalls = [];
  mockFailUpsert = false;
}

test("runSync pushes under records with real gym UUID and never sends gym-qoura", async () => {
  resetState();
  let state = createInitialData(new Date("2026-12-13T10:00:00.000Z"));
  state = {
    ...state,
    members: [
      {
        id: "m-1",
        memberNumber: "0001",
        name: "Ali",
        phone: "201001234567",
        joinedAt: "2026-12-13T10:00:00.000Z",
        updatedAt: "2026-12-13T10:00:00.000Z",
        deletedAt: null,
      },
    ],
  };

  await runSync(
    () => state,
    (next) => {
      state = next;
    },
  );

  assert.equal(mockUpsertCalls.length, 1);
  const pushedGym = mockUpsertCalls[0].find((r) => r.kind === "gym");
  assert.equal(pushedGym.id, "gym-uuid-a");
  assert.equal(pushedGym.data.id, "gym-uuid-a");
  assert.equal(pushedGym.data.name, "Gym A");
  assert.equal(state.gym.id, "gym-uuid-a");
  assert.ok(await asyncStorageStub.getItem("qoura.lastSync.user-a"));
  assert.equal(await asyncStorageStub.getItem("qoura.lastSyncSeq.user-a"), "2");
});

test("runSync isolates records per account and does not overwrite existing remote gym with seed", async () => {
  resetState();
  mockRemoteRecords.push(
    {
      owner_id: "user-a",
      kind: "gym",
      id: "gym-uuid-a",
      data: {
        id: "gym-uuid-a",
        name: "Remote Gym A",
        currency: "EGP",
        createdAt: "2026-12-10T00:00:00.000Z",
        updatedAt: "2026-12-10T00:00:00.000Z",
        deletedAt: null,
      },
      updated_at: "2026-12-10T00:00:00.000Z",
      server_seq: 5,
    },
    {
      owner_id: "user-b",
      kind: "members",
      id: "m-b",
      data: {
        id: "m-b",
        memberNumber: "0001",
        name: "Other Gym Member",
        phone: "201009999999",
        joinedAt: "2026-12-10T00:00:00.000Z",
        updatedAt: "2026-12-10T00:00:00.000Z",
        deletedAt: null,
      },
      updated_at: "2026-12-10T00:00:00.000Z",
      server_seq: 6,
    },
  );

  let state = createInitialData(new Date("2026-12-13T12:00:00.000Z"));
  await runSync(
    () => state,
    (next) => {
      state = next;
    },
  );

  // Should not have pushed local seed gym over Remote Gym A, and should not pull user-b's member
  assert.equal(mockUpsertCalls.length, 0);
  assert.equal(state.gym.name, "Remote Gym A");
  assert.equal(state.members.length, 0);
});

test("runSync does not advance checkpoints when push fails", async () => {
  resetState();
  mockFailUpsert = true;
  let state = createInitialData(new Date("2026-12-13T10:00:00.000Z"));

  await runSync(
    () => state,
    (next) => {
      state = next;
    },
  );

  assert.equal(await asyncStorageStub.getItem("qoura.lastSync.user-a"), null);
  assert.equal(await asyncStorageStub.getItem("qoura.lastSyncSeq.user-a"), null);
});
