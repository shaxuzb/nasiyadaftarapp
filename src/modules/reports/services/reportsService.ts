import { apiClient } from "../../../services/axiosService";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import {
  MonthlyStatistic,
  ReportTopDebtor,
  ReportsQueryParams,
  ReportsResponse,
} from "../types";
import { DEBTORS_PAGE_SIZE, readDebtorsPage, type DebtorsPage, type DebtorType } from "../utils/debtorsPage";

const DEFAULT_REPORTS_PARAMS: ReportsQueryParams = {
  months: 6,
  topDebtorsLimit: 10,
};

function asFiniteNumber(value: unknown, field: string): number {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    throw new Error(`Invalid reports field: ${field}`);
  }
  return numberValue;
}

function asFiniteNumberOrDefault(value: unknown, fallback: number): number {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function asNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid reports field: ${field}`);
  }
  return value.trim();
}

function asOptionalString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function unwrapReportsResponse(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const data = value as Record<string, unknown>;
  if (data.data && typeof data.data === "object") return data.data;
  if (data.result && typeof data.result === "object") return data.result;
  return value;
}

function parseTopDebtor(value: unknown, index: number): ReportTopDebtor {
  if (!value || typeof value !== "object") {
    throw new Error(`Invalid reports field: topDebtors[${index}]`);
  }

  const item = value as Record<string, unknown>;
  return {
    clientId: asFiniteNumber(item.clientId, `topDebtors[${index}].clientId`),
    fullName: asNonEmptyString(item.fullName, `topDebtors[${index}].fullName`),
    phoneNumber: asOptionalString(item.phoneNumber),
    balance: asFiniteNumber(item.balance, `topDebtors[${index}].balance`),
  };
}

function parseMonthlyStatistic(
  value: unknown,
  index: number,
): MonthlyStatistic {
  if (!value || typeof value !== "object") {
    throw new Error(`Invalid reports field: monthlyStatistics[${index}]`);
  }

  const item = value as Record<string, unknown>;
  return {
    month: asNonEmptyString(item.month, `monthlyStatistics[${index}].month`),
    year: asFiniteNumber(item.year, `monthlyStatistics[${index}].year`),
    monthNumber: asFiniteNumber(
      item.monthNumber,
      `monthlyStatistics[${index}].monthNumber`,
    ),
    debt: asFiniteNumber(item.debt, `monthlyStatistics[${index}].debt`),
    payment: asFiniteNumber(
      item.payment,
      `monthlyStatistics[${index}].payment`,
    ),
    balance: asFiniteNumber(
      item.balance,
      `monthlyStatistics[${index}].balance`,
    ),
  };
}

function parseReportsResponse(value: unknown): ReportsResponse {
  const unwrapped = unwrapReportsResponse(value);
  if (!unwrapped || typeof unwrapped !== "object" || Array.isArray(unwrapped)) {
    throw new Error("Invalid reports response");
  }

  const data = unwrapped as Record<string, unknown>;
  const rawTopDebtors = data.topDebtors;
  const monthlyStatistics = data.monthlyStatistics;

  if (
    rawTopDebtors !== undefined &&
    rawTopDebtors !== null &&
    !Array.isArray(rawTopDebtors)
  ) {
    throw new Error("Invalid reports field: topDebtors");
  }

  const totalDebt = asFiniteNumber(data.totalDebt, "totalDebt");
  const totalPayment = asFiniteNumber(data.totalPayment, "totalPayment");
  const remainingBalance = asFiniteNumber(
    data.remainingBalance,
    "remainingBalance",
  );
  const paymentEfficiencyPercent = asFiniteNumberOrDefault(
    data.paymentEfficiencyPercent,
    totalDebt > 0 ? (totalPayment / totalDebt) * 100 : 0,
  );

  return {
    totalDebt,
    totalPayment,
    remainingBalance,
    totalClients: asFiniteNumberOrDefault(data.totalClients, 0),
    activeDebtorsCount: asFiniteNumberOrDefault(data.activeDebtorsCount, 0),
    debtFreeClientsCount: asFiniteNumberOrDefault(data.debtFreeClientsCount, 0),
    totalTransactions: asFiniteNumberOrDefault(data.totalTransactions, 0),
    paymentEfficiencyPercent,
    currentMonthDebt: asFiniteNumberOrDefault(data.currentMonthDebt, totalDebt),
    currentMonthPayment: asFiniteNumberOrDefault(
      data.currentMonthPayment,
      totalPayment,
    ),
    currentMonthBalance: asFiniteNumberOrDefault(
      data.currentMonthBalance,
      remainingBalance,
    ),
    topDebtors: (rawTopDebtors ?? []).map(parseTopDebtor),
    monthlyStatistics: Array.isArray(monthlyStatistics)
      ? monthlyStatistics.map(parseMonthlyStatistic)
      : [],
  };
}

export async function getReports(
  params: Partial<ReportsQueryParams> = {},
  signal?: AbortSignal,
): Promise<ReportsResponse> {
  const requestParams = {
    ...DEFAULT_REPORTS_PARAMS,
    ...params,
  };
  const { data } = await apiClient.get<unknown>("/reports", {
    params: requestParams,
    signal,
  });

  return parseReportsResponse(data);
}

/** One page of debtors; null where the server does not have the list yet. */
export async function getReportDebtors(
  type: DebtorType,
  page: number,
  signal?: AbortSignal,
): Promise<DebtorsPage | null> {
  try {
    const { data } = await apiClient.get<unknown>("/reports/debtors", {
      params: { type, page, pageSize: DEBTORS_PAGE_SIZE },
      signal,
    });
    return readDebtorsPage(data, type, page);
  } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status === 404) return null;
    throw error;
  }
}

const EXCEL_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Letters, digits and dashes only, so every app it is shared to accepts it.
function createExportFileName(baseName: string): string {
  const safeName = baseName.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "report";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${safeName}-${timestamp}.xlsx`;
}

/** Downloads the currently selected organization's client report and opens the native save/share sheet. */
export async function exportClientsReport(
  dialogTitle = "Mijozlar hisoboti",
  /** The file's name, in the app's language: "mijozlar-hisoboti". */
  fileBaseName = "mijozlar-hisoboti",
): Promise<string> {
  // `apiClient` retains the application's token refresh/error behavior.
  const { data } = await apiClient.get<ArrayBuffer>("/reports/export/clients", {
    responseType: "arraybuffer",
    headers: { Accept: EXCEL_MIME_TYPE },
  });
  const file = new File(Paths.cache, createExportFileName(fileBaseName));
  file.create({ overwrite: true });
  file.write(new Uint8Array(data));

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Bu qurilmada faylni ulashish imkoniyati mavjud emas");
  }

  await Sharing.shareAsync(file.uri, {
    dialogTitle,
    mimeType: EXCEL_MIME_TYPE,
    UTI: "org.openxmlformats.spreadsheetml.sheet",
  });
  return file.uri;
}
