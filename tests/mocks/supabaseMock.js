let mockStaffExists = false;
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
};