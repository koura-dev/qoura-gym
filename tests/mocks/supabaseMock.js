let mockStaffExists = false;
let mockStaffData = null;
let mockGymInsertId = "gym-new";
let mockGymStatus = "active";
let mockRpcError = null;

function createSupabaseMock() {
  return {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      signOut: async () => {},
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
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
  setMockGymInsertId: (v) => { mockGymInsertId = v; },
  setMockGymStatus: (v) => { mockGymStatus = v; },
  setMockRpcError: (v) => { mockRpcError = v; },
  resetMocks: () => { mockStaffExists = false; mockStaffData = null; mockGymInsertId = "gym-new"; mockGymStatus = "active"; mockRpcError = null; },
};