const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(
  "src/modules/reports/services/reportsService.ts",
  "utf8",
);
const code = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

let request;
let requestCount = 0;
let debtorsAnswer;
const apiClient = {
  get: async (url, config) => {
    request = { url, config };
    if (url === "/reports/debtors") return debtorsAnswer();
    requestCount += 1;
    return {
      data:
        requestCount === 1
          ? {
              totalDebt: 600000,
              totalPayment: 280000,
              remainingBalance: 320000,
              topDebtors: [
                {
                  clientId: 82,
                  fullName: "Зохиджон akam",
                  phoneNumber: "+998913746666",
                  balance: 150000,
                },
                {
                  clientId: 81,
                  fullName: "Абай Зовхоз 38",
                  phoneNumber: "+998933160969",
                  balance: 70000,
                },
              ],
            }
          : {
              data: {
                totalDebt: "100000",
                totalPayment: 25000,
                remainingBalance: 75000,
                topDebtors: [
                  {
                    clientId: 1,
                    fullName: "Telefonisiz mijoz",
                    phoneNumber: null,
                    balance: "75000",
                  },
                ],
              },
            },
    };
  },
};
const moduleExports = {};
vm.runInNewContext(code, {
  exports: moduleExports,
  require(name) {
    if (name === "../../../services/axiosService") return { apiClient };
    if (name === "expo-file-system")
      return { File: class {}, Paths: { cache: "cache" } };
    if (name === "expo-sharing") return {};
    if (name === "../utils/debtorsPage")
      return { DEBTORS_PAGE_SIZE: 50, readDebtorsPage: (...args) => args };
    return {};
  },
  console,
  Uint8Array,
});

(async () => {
  const report = await moduleExports.getReports();
  assert.equal(request.url, "/reports");
  assert.equal(request.config.params.topDebtorsLimit, 10, "Default top debtors limit is 10");
  assert.equal(report.totalDebt, 600000);
  assert.equal(report.totalPayment, 280000);
  assert.equal(report.remainingBalance, 320000);
  assert.equal(report.totalClients, 0);
  assert.equal(report.activeDebtorsCount, 0);
  assert.equal(report.paymentEfficiencyPercent, (280000 / 600000) * 100);
  assert.equal(report.currentMonthDebt, 600000);
  assert.equal(report.currentMonthPayment, 280000);
  assert.equal(report.currentMonthBalance, 320000);
  assert.deepEqual(JSON.parse(JSON.stringify(report.topDebtors)), [
    {
      clientId: 82,
      fullName: "Зохиджон akam",
      phoneNumber: "+998913746666",
      balance: 150000,
    },
    {
      clientId: 81,
      fullName: "Абай Зовхоз 38",
      phoneNumber: "+998933160969",
      balance: 70000,
    },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(report.monthlyStatistics)), []);

  const wrappedReport = await moduleExports.getReports({ topDebtorsLimit: 50 });
  assert.equal(request.config.params.topDebtorsLimit, 50, "Requested top debtors limit is forwarded to API");
  assert.equal(wrappedReport.totalDebt, 100000);
  assert.equal(wrappedReport.remainingBalance, 75000);
  assert.equal(wrappedReport.topDebtors[0].phoneNumber, "");

  /* The paged list of debtors. */
  debtorsAnswer = async () => ({ data: "body" });
  const page = await moduleExports.getReportDebtors("overdue", 3);
  assert.deepEqual({ ...request.config.params }, { type: "overdue", page: 3, pageSize: 50 });
  assert.deepEqual([...page], ["body", "overdue", 3]);
  debtorsAnswer = async () => { throw { response: { status: 404 } }; };
  assert.equal(await moduleExports.getReportDebtors("top", 1), null, "A server without the list: null, not an error");
  debtorsAnswer = async () => { throw { response: { status: 500 } }; };
  await assert.rejects(async () => { try { await moduleExports.getReportDebtors("top", 1); } catch (error) { throw new Error(String(error.response.status)); } }, /500/);
  console.log("Reports new response parsing passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

const screenSource = fs.readFileSync("src/screens/ReportsScreen.tsx", "utf8");
assert.match(screenSource, /<FlatList<Debtor>/, "A single virtualized reports list");
assert.doesNotMatch(screenSource, /<ScrollView/, "Do not nest FlatList within ScrollView");
assert.match(screenSource, /useState<DebtorType>\("top"\)/, "Opens on the biggest debtors");
assert.match(screenSource, /onEndReached=\{loadMore\}/, "The next page loads while scrolling");
assert.match(screenSource, /list\.unavailable\s*\? data\.topDebtors/, "A server without the list: the report's own debtors");
