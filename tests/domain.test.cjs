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

Module._resolveFilename = function (request, parent, isMain, options) {
  const resolvedRequest = request.startsWith("@/")
    ? path.join(root, "src", request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

const { registerAttendance } = require("../src/domain/calculations/attendance.ts");
const {
  freezeSubscription,
  unfreezeSubscription,
} = require("../src/domain/calculations/freezing.ts");
const { calculateRemainingAmount } = require("../src/domain/calculations/payments.ts");
const {
  summarizeSubscription,
  summarizeSubscriptionWithBalance,
} = require("../src/domain/calculations/subscriptions.ts");
const {
  createDueExpiryNotifications,
  getExpiryReminderCandidates,
} = require("../src/domain/calculations/expiryNotifications.ts");
const {
  createEmptyData,
  createInitialData,
} = require("../src/data/seed/initialData.ts");
const { migrateQouraData } = require("../src/data/schema/migrateQouraData.ts");
const { assertQouraData } = require("../src/domain/validation.ts");
const { createReportPdfHtml } = require("../src/reports/reportDocuments.ts");
const {
  createQouraBackupFilename,
  parseQouraBackup,
  serializeQouraBackup,
} = require("../src/backup/backupFormat.ts");
const {
  createMemberQrPayload,
  parseMemberQrPayload,
} = require("../src/domain/qr/memberQr.ts");

const now = new Date("2026-12-03T08:00:00.000Z");

function makeSubscription(overrides = {}) {
  return {
    id: "subscription-1",
    memberId: "member-1",
    planId: "plan-monthly",
    startsAt: "2026-11-03T08:00:00.000Z",
    endsAt: "2026-12-10T08:00:00.000Z",
    price: 600,
    status: "active",
    ...overrides,
  };
}

test("summarizes membership state and remaining calendar days", () => {
  assert.deepEqual(
    summarizeSubscription(makeSubscription({ endsAt: "2026-12-03T00:00:00.000Z" }), now),
    { status: "expiring", daysRemaining: 0 },
  );
  assert.deepEqual(
    summarizeSubscription(makeSubscription({ endsAt: "2026-12-02T00:00:00.000Z" }), now),
    { status: "expired", daysRemaining: -1 },
  );
  assert.equal(summarizeSubscription(makeSubscription({ status: "frozen" }), now).status, "frozen");
  assert.equal(summarizeSubscription(makeSubscription(), now).status, "active");
});

test("freezes by elapsed interval and resumes with a date-derived status", () => {
  const subscription = makeSubscription({ endsAt: "2026-12-10T08:00:00.000Z" });
  const period = {
    id: "freeze-1",
    subscriptionId: subscription.id,
    startsAt: "2026-12-01T00:00:00.000Z",
    endsAt: "2026-12-04T00:00:00.000Z",
  };
  const result = freezeSubscription(subscription, period);

  assert.equal(result.subscription.endsAt, "2026-12-13T08:00:00.000Z");
  assert.equal(result.subscription.status, "frozen");
  assert.equal(unfreezeSubscription(result.subscription, now).status, "active");
  assert.throws(() => freezeSubscription(subscription, period, [period]), /overlaps/);
});

test("calculates remaining balance only from payments for this subscription", () => {
  const subscription = makeSubscription();
  const payments = [
    {
      id: "payment-1",
      memberId: subscription.memberId,
      subscriptionId: subscription.id,
      amount: 450,
      method: "cash",
      paidAt: now.toISOString(),
    },
    {
      id: "payment-2",
      memberId: subscription.memberId,
      subscriptionId: "another-subscription",
      amount: 300,
      method: "cash",
      paidAt: now.toISOString(),
    },
  ];

  assert.equal(calculateRemainingAmount(subscription, payments), 150);
  assert.deepEqual(summarizeSubscriptionWithBalance(subscription, payments, now), {
    status: "active",
    daysRemaining: 7,
    remainingAmount: 150,
    hasOutstandingBalance: true,
  });
  assert.equal(calculateRemainingAmount(subscription, [{ ...payments[0], amount: 700 }]), 0);
});

test("blocks attendance within two hours and returns the last check-in time", () => {
  const lastCheckIn = {
    id: "attendance-1",
    memberId: "member-1",
    checkedInAt: "2026-12-03T06:00:00.000Z",
    source: "qr",
  };
  const input = { id: "attendance-2", memberId: "member-1", source: "manual" };

  const duplicate = registerAttendance([lastCheckIn], input, new Date("2026-12-03T07:59:00Z"));
  assert.equal(duplicate.status, "duplicate");
  assert.equal(duplicate.lastCheckIn.checkedInAt, lastCheckIn.checkedInAt);
  assert.equal(duplicate.nextAllowedAt, "2026-12-03T08:00:00.000Z");
  assert.equal(
    registerAttendance([lastCheckIn], input, new Date("2026-12-03T08:00:00Z")).status,
    "registered",
  );
});

test("creates and parses canonical offline member QR payloads", () => {
  const payload = createMemberQrPayload("member-42");
  assert.equal(payload, "QOURA:MEMBER:member-42");
  assert.equal(parseMemberQrPayload(payload), "member-42");
  assert.equal(parseMemberQrPayload("qoura:member:member-42"), "member-42");
  assert.equal(parseMemberQrPayload("QOURA:MEMBER:"), null);
  assert.throws(() => createMemberQrPayload("  "), /Member ID is required/);
});

test("normalizes and validates Egyptian phone numbers", () => {
  const { normalizePhone, isValidEgyptianPhone } = require("../src/localization/formatNumbers.ts");

  // Leading 0 (Egyptian format)
  const n1 = normalizePhone("01012345678");
  assert.equal(n1.isValid, true);
  assert.equal(n1.e164, "+201012345678");
  assert.equal(n1.national, "1012345678");

  // E.164 format
  const n2 = normalizePhone("+201012345678");
  assert.equal(n2.isValid, true);
  assert.equal(n2.e164, "+201012345678");
  assert.equal(n2.national, "1012345678");

  // Country code without +
  const n3 = normalizePhone("201012345678");
  assert.equal(n3.isValid, true);
  assert.equal(n3.e164, "+201012345678");
  assert.equal(n3.national, "1012345678");

  // Double-zero prefix
  const n4 = normalizePhone("00201012345678");
  assert.equal(n4.isValid, true);
  assert.equal(n4.e164, "+201012345678");
  assert.equal(n4.national, "1012345678");

  // National without leading 0
  const n5 = normalizePhone("1012345678");
  assert.equal(n5.isValid, true);
  assert.equal(n5.e164, "+201012345678");
  assert.equal(n5.national, "1012345678");

  // All Egyptian mobile prefixes
  assert.equal(isValidEgyptianPhone("01012345678"), true); // 10
  assert.equal(isValidEgyptianPhone("01112345678"), true); // 11
  assert.equal(isValidEgyptianPhone("01212345678"), true); // 12
  assert.equal(isValidEgyptianPhone("01512345678"), true); // 15

  // Invalid: wrong prefix
  assert.equal(isValidEgyptianPhone("01312345678"), false);
  assert.equal(isValidEgyptianPhone("01912345678"), false);

  // Invalid: too short
  assert.equal(isValidEgyptianPhone("010123456"), false);
  assert.equal(isValidEgyptianPhone("010123456789"), false);

  // Invalid: landline prefix
  assert.equal(isValidEgyptianPhone("0212345678"), false);

  // Arabic/Indic digits
  const n6 = normalizePhone("٠١٠١٢٣٤٥٦٧٨");
  assert.equal(n6.isValid, true);
  assert.equal(n6.e164, "+201012345678");
});



test("starts with empty operational data and valid offline settings", () => {
  const data = createInitialData(now);

  assert.equal(data.schemaVersion, 4);
  assert.equal(data.gym.currency, "EGP");
  assert.equal(data.members.length, 0);
  assert.equal(data.membershipPlans.length, 0);
  assert.equal(data.subscriptions.length, 0);
  assert.equal(data.freezePeriods.length, 0);
  assert.equal(data.payments.length, 0);
  assert.equal(data.expenses.length, 0);
  assert.equal(data.attendance.length, 0);
  assert.equal(data.notifications.length, 0);
  assert.equal(data.settings.direction, "rtl");
  assert.equal(data.settings.numberingSystem, "latn");
  assertQouraData(data);
});

test("creates one in-app expiry notification for the current subscription", () => {
  const base = createInitialData(now);
  const member = {
    id: "member-1",
    memberNumber: "1",
    name: "أحمد",
    phone: "+201001234567",
    joinedAt: now.toISOString(),
  };
  const plan = {
    id: "plan-monthly",
    code: "monthly",
    name: "شهري",
    durationDays: 30,
    price: 600,
    isActive: true,
  };
  const subscription = makeSubscription({
    endsAt: "2026-12-05T00:00:00.000Z",
  });
  const data = {
    ...base,
    members: [member],
    membershipPlans: [plan],
    subscriptions: [subscription],
  };

  const candidates = getExpiryReminderCandidates(data, now);
  const due = createDueExpiryNotifications(data, now);

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].reminderDate, "2026-12-02");
  assert.equal(due.length, 1);
  assert.equal(due[0].memberId, member.id);
  assert.equal(due[0].status, "new");
  assert.equal(
    createDueExpiryNotifications({ ...data, notifications: due }, now).length,
    0,
  );
  assert.equal(
    getExpiryReminderCandidates(
      {
        ...data,
        subscriptions: [{ ...subscription, status: "frozen" }],
      },
      now,
    ).length,
    0,
  );
});

test("migrates schema version 2 data without discarding existing records", () => {
  const versionFour = createInitialData(now);
  const { notifications, ...versionTwo } = versionFour;
  const member = {
    id: "member-legacy",
    memberNumber: "17",
    name: "ليلى",
    phone: "+201001234567",
    joinedAt: now.toISOString(),
  };
  const migrated = migrateQouraData({
    ...versionTwo,
    schemaVersion: 2,
    members: [member],
  });

  assert.deepEqual(migrated.notifications, []);
  assert.equal(migrated.schemaVersion, 4);
  assert.equal(migrated.gym.id, versionFour.gym.id);
  assert.deepEqual(migrated.members, [
    {
      ...member,
      updatedAt: member.joinedAt,
      deletedAt: null,
    },
  ]);
  assertQouraData(migrated);
});

test("creates empty operational data while preserving gym and user settings", () => {
  const initial = createInitialData(now);
  const gym = { ...initial.gym, name: "My Gym", currency: "USD" };
  const settings = {
    ...initial.settings,
    locale: "en",
    direction: "ltr",
    whatsappReminderTemplate: "Hi {الاسم}, date {التاريخ}, due {المبلغ}",
  };
  const data = createEmptyData(gym, settings, now);

  assert.equal(data.schemaVersion, 4);
  assert.equal(data.gym.name, "My Gym");
  assert.equal(data.gym.currency, "USD");
  assert.equal(data.gym.createdAt, initial.gym.createdAt);
  assert.equal(data.gym.updatedAt, now.toISOString());
  assert.equal(data.gym.deletedAt, null);
  assert.equal(data.settings.locale, "en");
  assert.equal(data.settings.direction, "ltr");
  assert.equal(
    data.settings.whatsappReminderTemplate,
    settings.whatsappReminderTemplate,
  );
  assert.deepEqual(
    [
      data.members,
      data.membershipPlans,
      data.subscriptions,
      data.freezePeriods,
      data.payments,
      data.expenses,
      data.attendance,
    ],
    [[], [], [], [], [], [], []],
  );
  assertQouraData(data);
});

test("serializes versioned backup envelopes and strictly validates restores", () => {
  const data = createInitialData(now);
  const createdAt = new Date(2026, 8, 7, 5, 6);
  const json = serializeQouraBackup(data, createdAt);
  const envelope = JSON.parse(json);

  assert.equal(envelope.appId, "qoura");
  assert.equal(envelope.schemaVersion, data.schemaVersion);
  assert.equal(envelope.createdAt, createdAt.toISOString());
  assert.equal(
    createQouraBackupFilename(createdAt),
    "Qoura_Backup_2026-09-07_05-06.json",
  );
  assert.deepEqual(parseQouraBackup(json), data);
  assert.throws(
    () =>
      parseQouraBackup(
        JSON.stringify({ ...envelope, schemaVersion: envelope.schemaVersion + 1 }),
      ),
    /schema version does not match/,
  );
  assert.throws(
    () =>
      parseQouraBackup(
        JSON.stringify({
          ...envelope,
          data: { ...data, members: [{ id: "incomplete" }] },
        }),
      ),
    /valid Qoura data set/,
  );
});

test("generates local financial PDF content with period totals", () => {
  const data = createInitialData(now);
  data.members.push({
    id: "member-1",
    memberNumber: "1",
    name: "أحمد",
    phone: "+201001234567",
    joinedAt: now.toISOString(),
  });
  data.payments.push({
    id: "payment-1",
    memberId: "member-1",
    subscriptionId: "subscription-1",
    amount: 500,
    method: "cash",
    paidAt: "2026-12-03T08:30:00.000Z",
  });
  data.expenses.push({
    id: "expense-1",
    amount: 125,
    category: "Supplies",
    title: "Cleaning",
    occurredAt: "2026-12-03T09:30:00.000Z",
  });
  data.expenses.push({
    id: "expense-old",
    amount: 900,
    category: "Rent",
    occurredAt: "2026-11-03T09:30:00.000Z",
  });
  const t = (key) => key;
  const options = {
    data,
    locale: "en",
    period: "today",
    type: "financial",
    t,
    now,
  };

  const html = createReportPdfHtml(options);
  assert.match(html, /500 EGP/);
  assert.match(html, /125 EGP/);
  assert.match(html, /375 EGP/);
  assert.doesNotMatch(html, /900 EGP/);
  assert.match(html, /<table>/);
  assert.match(html, /12\/03\/2026/);
});

test("generates RTL member and attendance PDF content with safe HTML", () => {
  const data = createInitialData(now);
  data.members.push({
    id: "member-1",
    memberNumber: "1",
    name: "<أحمد>",
    phone: "+201001234567",
    joinedAt: now.toISOString(),
  });
  data.members.push({
    id: "member-2",
    memberNumber: "2",
    name: "=1+1",
    phone: "+201009876543",
    joinedAt: now.toISOString(),
  });
  data.membershipPlans.push({
    id: "plan-monthly",
    code: "monthly",
    name: "شهري",
    durationDays: 30,
    price: 600,
    isActive: true,
  });
  data.subscriptions.push(makeSubscription({
    endsAt: "2026-12-10T08:00:00.000Z",
  }));
  data.attendance.push({
    id: "attendance-1",
    memberId: "member-1",
    checkedInAt: "2026-12-03T08:30:00.000Z",
    source: "qr",
  });
  const t = (key) => key;
  const membersHtml = createReportPdfHtml({
    data,
    locale: "ar",
    period: "month",
    type: "members",
    t,
    now,
  });
  const attendanceHtml = createReportPdfHtml({
    data,
    locale: "en",
    period: "today",
    type: "attendance",
    t,
    now,
  });

  assert.match(membersHtml, /lang="ar" dir="rtl"/);
  assert.match(membersHtml, /&lt;أحمد&gt;/);
  assert.match(membersHtml, /statusActive/);
  assert.match(membersHtml, /reportIssuedAt/);
  assert.match(attendanceHtml, /12\/03\/2026/);
  assert.match(attendanceHtml, /\d{1,2}:\d{2}/);
  assert.match(attendanceHtml, /attendanceSourceQr/);
});

const { syncOnce, emptySyncState } = require("../src/sync/syncCore.ts");

// In-memory stand-in for the records table, with the same "newest edit wins" rule as schema.sql.
function fakeCloud() {
  const rows = new Map();
  let seq = 0;
  return {
    rows,
    pushes: 0,
    async pull(cursor) {
      return structuredClone([...rows.values()].filter((row) => row.seq > cursor).sort((a, b) => a.seq - b.seq).slice(0, 2));
    },
    async push(records) {
      this.pushes += 1;
      for (const record of records) {
        const key = `${record.kind}/${record.id}`;
        const old = rows.get(key);
        if (old && Date.parse(record.updatedAt) < Date.parse(old.updatedAt)) continue;
        rows.set(key, structuredClone({ ...record, seq: ++seq }));
      }
    },
  };
}

function fakeDevice(data) {
  const device = { data, state: emptySyncState() };
  device.host = {
    apply: async (change) => (device.data = change(device.data)),
    loadState: async () => structuredClone(device.state),
    saveState: async (state) => { device.state = structuredClone(state); },
  };
  return device;
}

const member = (id, updatedAt, name = id) => ({
  id, memberNumber: id, name, phone: "01000000000",
  joinedAt: updatedAt, updatedAt, deletedAt: null,
});

test("sync moves records between devices and the newest edit wins", async () => {
  const cloud = fakeCloud();
  const first = fakeDevice(createInitialData(new Date("2026-01-01T00:00:00Z")));
  first.data.gym = { ...first.data.gym, name: "Real Gym" };
  first.data.members = ["a", "b", "c"].map((id) => member(id, "2026-01-02T00:00:00.000Z"));
  await syncOnce(cloud, first.host);

  // A fresh install has a newer placeholder gym that must not replace the real one.
  const second = fakeDevice(createInitialData(new Date("2026-02-01T00:00:00Z")));
  await syncOnce(cloud, second.host);
  assert.equal(second.data.gym.name, "Real Gym");
  assert.equal(second.data.members.length, 3);
  assert.equal(cloud.rows.get("gym/gym-qoura").data.name, "Real Gym");

  second.data = { ...second.data, members: second.data.members.map((m) => m.id === "a" ? member("a", "2026-03-01T00:00:00.000Z", "new") : m) };
  first.data = { ...first.data, members: first.data.members.map((m) => m.id === "a" ? member("a", "2026-02-15T00:00:00.000Z", "stale") : m) };
  await syncOnce(cloud, second.host);
  await syncOnce(cloud, first.host);
  assert.equal(first.data.members.find((m) => m.id === "a").name, "new");
});

test("sync with nothing new keeps the same data and uploads nothing", async () => {
  const cloud = fakeCloud();
  const device = fakeDevice(createInitialData(now));
  await syncOnce(cloud, device.host);
  await syncOnce(cloud, device.host);
  const data = device.data;
  const pushes = cloud.pushes;
  await syncOnce(cloud, device.host);
  assert.equal(device.data, data);
  assert.equal(cloud.pushes, pushes);
});

test("a failed upload is retried on the next sync", async () => {
  const cloud = fakeCloud();
  const device = fakeDevice(createInitialData(now));
  const push = cloud.push;
  cloud.push = async () => { throw new Error("offline"); };
  await assert.rejects(syncOnce(cloud, device.host));
  cloud.push = push;
  await syncOnce(cloud, device.host);
  assert.equal(cloud.rows.size, 1);
});
