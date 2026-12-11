import { buildMemberListItems } from "@/features/members/memberList";
import type { QouraData, PaymentMethod } from "@/domain/models";
import type {
  DashboardMessageKey,
  Locale,
  MessageValues,
} from "@/localization/dashboardMessages";
import { formatNumber } from "@/localization/formatNumbers";

export type ReportPeriod = "today" | "month" | "all";
export type ReportType = "financial" | "members" | "attendance";

type Translate = (
  key: DashboardMessageKey,
  values?: MessageValues,
) => string;

interface ReportOptions {
  data: QouraData;
  locale: Locale;
  period: ReportPeriod;
  type: ReportType;
  t: Translate;
  now?: Date;
}

interface ReportSummary {
  label: string;
  value: string;
}

interface ReportModel {
  title: string;
  period: string;
  gymName: string;
  summary: ReportSummary[];
  headers: string[];
  rows: string[][];
}

const paymentMethodMessages: Record<PaymentMethod, DashboardMessageKey> = {
  cash: "paymentMethodCash",
  card: "paymentMethodCard",
  transfer: "paymentMethodTransfer",
  other: "paymentMethodOther",
};

const reportTitleMessages: Record<ReportType, DashboardMessageKey> = {
  financial: "reportFinancialTitle",
  members: "reportMembersTitle",
  attendance: "reportAttendanceTitle",
};

const periodMessages: Record<ReportPeriod, DashboardMessageKey> = {
  today: "periodToday",
  month: "periodMonth",
  all: "periodAll",
};

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isInPeriod(value: string, period: ReportPeriod, now: Date): boolean {
  if (period === "all") {
    return true;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid report date: ${value}`);
  }
  if (period === "today") {
    return localDateKey(date) === localDateKey(now);
  }
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
}

function formatDate(
  value: string,
  locale: Locale,
  withTime = false,
): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid report date: ${value}`);
  }
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(dateLocale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

function formatTime(value: string, locale: Locale): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid report date: ${value}`);
  }
  const dateLocale = locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(dateLocale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatMoney(amount: number, data: QouraData): string {
  return `${formatNumber(amount)} ${data.gym.currency}`;
}

function buildModel(options: ReportOptions): ReportModel {
  const { data, locale, period, t } = options;
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Report date is invalid.");
  }

  const title = t(reportTitleMessages[options.type]);
  const periodLabel =
    options.type === "members" ? t("reportAllMembers") : t(periodMessages[period]);
  const model: ReportModel = {
    title,
    period: periodLabel,
    gymName: data.gym.name || t("brandName"),
    summary: [],
    headers: [],
    rows: [],
  };

  if (options.type === "financial") {
    const membersById = new Map(data.members.map((member) => [member.id, member]));
    const payments = data.payments
      .filter((payment) => !payment.deletedAt)
      .filter((payment) => isInPeriod(payment.paidAt, period, now));
    const expenses = data.expenses
      .filter((expense) => !expense.deletedAt)
      .filter((expense) => isInPeriod(expense.occurredAt, period, now));
    const income = payments.reduce((total, payment) => total + payment.amount, 0);
    const expenseTotal = expenses.reduce((total, expense) => total + expense.amount, 0);
    model.summary = [
      { label: t("incomeTotal"), value: formatMoney(income, data) },
      { label: t("expenseTotal"), value: formatMoney(expenseTotal, data) },
      { label: t("netIncome"), value: formatMoney(income - expenseTotal, data) },
    ];
    model.headers = [
      t("reportDate"),
      t("reportOperation"),
      t("reportDescription"),
      t("reportAmount"),
    ];
    const operations = [
      ...payments.map((payment) => ({
        date: payment.paidAt,
        type: t("paymentRecord"),
        description: `${membersById.get(payment.memberId)?.name ?? t("unknownMember")} · ${t(paymentMethodMessages[payment.method])}`,
        amount: payment.amount,
      })),
      ...expenses.map((expense) => ({
        date: expense.occurredAt,
        type: t("expenseRecord"),
        description: expense.title || expense.category,
        amount: expense.amount,
      })),
    ].sort((left, right) => Date.parse(left.date) - Date.parse(right.date));
    model.rows = operations.map((operation) => [
      formatDate(operation.date, locale, true),
      operation.type,
      operation.description,
      formatMoney(operation.amount, data),
    ]);
    return model;
  }

  const members = buildMemberListItems(data, now);
  // buildMemberListItems already filters deleted members, subscriptions, plans, and payments
  if (options.type === "members") {
    const countByStatus = {
      active: members.filter(
        (item) => item.status === "active" || item.status === "expiring",
      ).length,
      expired: members.filter((item) => item.status === "expired").length,
      frozen: members.filter((item) => item.status === "frozen").length,
      noSubscription: members.filter((item) => item.status === null).length,
    };
    model.summary = [
      { label: t("statusActive"), value: formatNumber(countByStatus.active) },
      { label: t("statusExpired"), value: formatNumber(countByStatus.expired) },
      { label: t("statusFrozen"), value: formatNumber(countByStatus.frozen) },
      {
        label: t("statusNoSubscription"),
        value: formatNumber(countByStatus.noSubscription),
      },
    ];
    model.headers = [
      t("memberNumberLabel"),
      t("reportMember"),
      t("reportStatus"),
      t("reportExpiresAt"),
    ];
    model.rows = members.map((item) => {
      const statusMessage: DashboardMessageKey =
        item.status === null
          ? "statusNoSubscription"
          : item.status === "active"
            ? "statusActive"
            : item.status === "expiring"
              ? "statusExpiring"
              : item.status === "expired"
                ? "statusExpired"
                : "statusFrozen";
      return [
        item.member.memberNumber,
        item.member.name,
        t(statusMessage),
        item.subscription ? formatDate(item.subscription.endsAt, locale) : "—",
      ];
    });
    return model;
  }

  const membersById = new Map(data.members.map((member) => [member.id, member]));
  const attendance = data.attendance
    .filter((record) => !record.deletedAt)
    .filter((record) => isInPeriod(record.checkedInAt, period, now))
    .sort((left, right) => Date.parse(right.checkedInAt) - Date.parse(left.checkedInAt));
  model.summary = [
    { label: t("reportAttendanceCount"), value: formatNumber(attendance.length) },
  ];
  model.headers = [
    t("reportDate"),
    t("reportTime"),
    t("memberNumberLabel"),
    t("reportMember"),
    t("reportSource"),
  ];
  model.rows = attendance.map((record) => {
    const member = membersById.get(record.memberId);
    return [
      formatDate(record.checkedInAt, locale),
      formatTime(record.checkedInAt, locale),
      member?.memberNumber ?? "—",
      member?.name ?? t("unknownMember"),
      t(record.source === "qr" ? "attendanceSourceQr" : "attendanceSourceManual"),
    ];
  });
  return model;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createReportPdfHtml(options: ReportOptions): string {
  const model = buildModel(options);
  const direction = options.locale === "ar" ? "rtl" : "ltr";
  const generatedAt = formatDate(
    (options.now ?? new Date()).toISOString(),
    options.locale,
  );
  const summary = model.summary
    .map(
      ({ label, value }) =>
        `<div class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`,
    )
    .join("");
  const headers = model.headers
    .map((header) => `<th>${escapeHtml(header)}</th>`)
    .join("");
  const rows = model.rows.length
    ? model.rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`,
        )
        .join("")
    : `<tr><td class="empty" colspan="${model.headers.length}">${escapeHtml(options.t("reportNoRecords"))}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="${options.locale}" dir="${direction}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(model.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: Tahoma, Arial, sans-serif; color: #17213a; direction: ${direction}; margin: 0; font-size: 12px; }
    header { background: #050B1A; color: #F7F8FC; border-bottom: 5px solid #F5B719; padding: 20px 22px; border-radius: 12px; }
    header .brand { color: #F5B719; font-size: 11px; font-weight: bold; margin-bottom: 6px; }
    h1 { font-size: 21px; margin: 0 0 7px; }
    header p { color: #C4CCDA; margin: 0; }
    .gym { margin-top: 6px; }
    .summary { display: flex; flex-wrap: wrap; gap: 9px; margin: 16px 0; }
    .metric { flex: 1 1 28%; min-width: 120px; padding: 11px; border: 1px solid #DDE2EA; border-inline-start: 3px solid #F5B719; border-radius: 8px; }
    .metric span, .metric strong { display: block; }
    .metric span { color: #596579; margin-bottom: 5px; }
    .metric strong { color: #050B1A; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-top: 14px; }
    th { background: #141F39; color: #F7F8FC; text-align: start; padding: 9px 7px; }
    td { border-bottom: 1px solid #DDE2EA; padding: 8px 7px; vertical-align: top; }
    tbody tr:nth-child(even) { background: #F5F7FA; }
    .empty { color: #596579; text-align: center; padding: 18px; }
    footer { border-top: 1px solid #DDE2EA; color: #69758A; font-size: 9px; margin-top: 20px; padding-top: 8px; }
  </style>
</head>
<body>
  <header>
    <div class="brand">QOURA</div>
    <h1>${escapeHtml(model.title)}</h1>
    <p>${escapeHtml(options.t("reportPeriod"))}: ${escapeHtml(model.period)}</p>
    <p class="gym">${escapeHtml(options.t("reportGym"))}: ${escapeHtml(model.gymName)}</p>
    <p>${escapeHtml(options.t("reportIssuedAt"))}: ${escapeHtml(generatedAt)}</p>
  </header>
  <section class="summary">${summary}</section>
  <table>
    <thead><tr>${headers}</tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <footer>${escapeHtml(options.t("reportGeneratedOffline"))}</footer>
</body>
</html>`;
}

