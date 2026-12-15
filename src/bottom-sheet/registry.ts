import { SheetRegistry } from "./types";
import { StaffSheet } from "../modules/staff/components/StaffSheet";
import {
  TransactionSheet,
  TransactionSheetProvider,
} from "./sheets/TransactionSheet";
import { TransactionDetailSheet } from "./sheets/TransactionDetailSheet";
import { LanguageSheet } from "./sheets/LanguageSheet";
import { OrganizationProfileSheet } from "./sheets/OrganizationProfileSheet";
import { PaymentCheckoutSheet } from "./sheets/PaymentCheckoutSheet";
import { PaymentStatusSheet } from "./sheets/PaymentStatusSheet";
import { PaymentDetailSheet } from "./sheets/PaymentDetailSheet";
import { PendingPaymentsSheet } from "./sheets/PendingPaymentsSheet";
import { TelegramBotsSheet } from "./sheets/TelegramBotsSheet";
import { LegalSheet } from "./sheets/LegalSheet";
import { DatePickerSheet } from "./sheets/DatePickerSheet";
import { BlacklistOrganizationsSheet } from "./sheets/BlacklistOrganizationsSheet";
import { OrganizationCurrencySheet } from "./sheets/OrganizationCurrencySheet";
import { AiAssistantSheet } from "../modules/ai-assistant/components/AiAssistantSheet";
import { UnsentRecordsSheet } from "../modules/offline/components/UnsentRecordsSheet";
import { CustomerInsightSheet } from "../modules/clients/components/CustomerInsightSheet";
import { VoiceEntrySheet } from "../modules/ai-assistant/components/VoiceEntrySheet";
import { DebtAnalysisSheet } from "../modules/ai-assistant/backend/DebtAnalysisSheet";

export const sheetRegistry: SheetRegistry = {
  customerInsight: {
    component: CustomerInsightSheet,
    // Nearly the whole screen: the full summary scrolls inside it.
    snapPoints: ["92%"],
    enablePanDownToClose: true,
  },
  voiceEntry: {
    component: VoiceEntrySheet,
    // As tall as the step it is on: listening, picking a customer, searching.
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  debtAnalysis: {
    component: DebtAnalysisSheet,
    snapPoints: ["92%"],
    enablePanDownToClose: true,
  },
  unsentRecords: {
    component: UnsentRecordsSheet,
    snapPoints: ["75%"],
    enablePanDownToClose: true,
  },
  transaction: {
    component: TransactionSheet,
    provider: TransactionSheetProvider,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  transactionDetail: {
    component: TransactionDetailSheet,
    // As tall as the details, not a fixed share of the screen: 88% of a
    // tablet is mostly empty.
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  language: {
    component: LanguageSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
    dismissKeyboardOnOpen: false,
  },
  organizationProfile: {
    component: OrganizationProfileSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
    dismissKeyboardOnOpen: false,
  },
  staff: {
    component: StaffSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
    dismissKeyboardOnOpen: false,
  },
  paymentCheckout: {
    component: PaymentCheckoutSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  paymentStatus: {
    component: PaymentStatusSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  paymentDetail: {
    component: PaymentDetailSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  pendingPayments: {
    component: PendingPaymentsSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  telegramBots: {
    component: TelegramBotsSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  legal: {
    component: LegalSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  datePicker: {
    component: DatePickerSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
    // Opens from inside the add-customer sheet; with the default "switch" that
    // sheet slid out of view the moment the calendar appeared.
    stackBehavior: "push",
  },
  blacklistOrganizations: {
    component: BlacklistOrganizationsSheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  organizationCurrency: {
    component: OrganizationCurrencySheet,
    enableDynamicSizing: true,
    enablePanDownToClose: true,
  },
  aiAssistant: {
    component: AiAssistantSheet,
    // A chat: a fixed height the messages scroll in, not as tall as they are.
    snapPoints: ["88%"],
    keyboardHandling: "self",
    enablePanDownToClose: true,
  },
};
