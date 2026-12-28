import { BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { ComponentType, ReactElement, ReactNode } from "react";
import { Transaction } from "../modules/transactions/types";
import type {
  OrganizationMembership,
  UpdateCurrentOrganizationRequest,
} from "../modules/organization/types";
import type {
  SmsPackage,
  SubscriptionPlan,
} from "../modules/subscription/types";
import type { PendingPaymentReference } from "../modules/payments/types";
import type { BlacklistedOrganization } from "../modules/clients/types";
import type { CustomerInsight } from "../modules/clients/utils/customerInsight";
import type { VoiceProposal } from "../modules/ai-assistant/backend/aiContract";

export type SheetType =
  | "transaction"
  | "transactionDetail"
  | "language"
  | "appIcon"
  | "organizationProfile"
  | "staff"
  | "paymentCheckout"
  | "paymentStatus"
  | "paymentDetail"
  | "pendingPayments"
  | "telegramBots"
  | "legal"
  | "datePicker"
  | "blacklistOrganizations"
  | "organizationCurrency"
  | "unsentRecords"
  | "customerInsight"
  | "voiceEntry"
  | "debtAnalysis";

export interface TransactionSheetProps {
  customerId: number;
  type?: "debt" | "payment";
  customerName?: string;
  customerPhone?: string;
  /** Shows the blacklist warning even when the client list is not loaded. */
  isBlacklisted?: boolean;
  onOpenProfile?: () => void;
  currentBalance?: number;
  /** Filled in from what the AI assistant understood; the user still saves. */
  prefill?: {
    /** null when it was not said: the form asks for it. */
    amount: number | null;
    note: string;
    dueDate: string | null;
    /** What was heard, shown above the fields with anything worth checking. */
    voice?: VoiceProposal;
  };
  /** Opened by speaking: pick another customer for the same entry. */
  onChangeCustomer?: () => void;
}

export interface TransactionDetailSheetProps {
  transaction: Transaction;
  customerName: string;
}

export type LanguageSheetProps = Record<never, never>;

export type AppIconSheetProps = Record<never, never>;


export type UnsentRecordsSheetProps = Record<never, never>;

export interface CustomerInsightSheetProps {
  insight: CustomerInsight;
  customerName: string;
  /** What the customer owes now, as the customer screen shows it. */
  balance?: number;
}

export interface VoiceEntrySheetProps {
  /** Already heard: only the customer is to be picked. Without it, it listens. */
  proposal?: VoiceProposal;
}

export interface DebtAnalysisSheetProps {
  target: { kind: "client"; id: number; name: string; phone?: string } | { kind: "shop" };
}

export type TelegramBotsSheetProps = Record<never, never>;

export type LegalSheetProps = Record<never, never>;

export type OrganizationCurrencySheetProps = Record<never, never>;

export interface BlacklistOrganizationsSheetProps {
  customerId: number;
  customerName: string;
  /** Pass when already known (the profile has them); otherwise the sheet loads them. */
  organizations?: BlacklistedOrganization[];
}

export interface DatePickerSheetProps {
  /** The currently chosen day, "YYYY-MM-DD". */
  value: string;
  /** The latest pickable day, "YYYY-MM-DD"; today when omitted, none with a `minDate`. */
  maxDate?: string;
  /** The earliest pickable day, "YYYY-MM-DD": a date ahead, such as a due date. */
  minDate?: string;
  title: string;
  onSelect: (value: string) => void;
}

/** The open shop's staff; the shop comes from the account, not the caller. */
export type StaffSheetProps = Record<string, never>;

export interface OrganizationProfileSheetProps {
  organization: OrganizationMembership;
  onSubmit: (payload: UpdateCurrentOrganizationRequest) => Promise<void>;
}

export type PaymentCheckoutSheetProps =
  | {
      productType: "subscription";
      plan: SubscriptionPlan;
      /** The term chosen on the plan's card; absent means one month. */
      months?: number;
      /** More time on the current plan instead of buying it. */
      renew?: boolean;
    }
  | {
      productType: "sms_package";
      package: SmsPackage;
    };

export interface PaymentStatusSheetProps {
  orderId: number;
  /**
   * The user has just come back from the payment page: ask the server how the
   * payment went as soon as the sheet opens.
   */
  syncOnMount?: boolean;
}

export interface PaymentDetailSheetProps {
  orderId: number;
}

export interface PendingPaymentsSheetProps {
  payments: PendingPaymentReference[];
}

export interface SheetPropsMap {
  transaction: TransactionSheetProps;
  transactionDetail: TransactionDetailSheetProps;
  language: LanguageSheetProps;
  appIcon: AppIconSheetProps;
  organizationProfile: OrganizationProfileSheetProps;
  staff: StaffSheetProps;
  paymentCheckout: PaymentCheckoutSheetProps;
  paymentStatus: PaymentStatusSheetProps;
  paymentDetail: PaymentDetailSheetProps;
  pendingPayments: PendingPaymentsSheetProps;
  telegramBots: TelegramBotsSheetProps;
  legal: LegalSheetProps;
  datePicker: DatePickerSheetProps;
  blacklistOrganizations: BlacklistOrganizationsSheetProps;
  organizationCurrency: OrganizationCurrencySheetProps;
  unsentRecords: UnsentRecordsSheetProps;
  customerInsight: CustomerInsightSheetProps;
  voiceEntry: VoiceEntrySheetProps;
  debtAnalysis: DebtAnalysisSheetProps;
}

export interface SheetRenderProps<T extends SheetType> {
  closeSheet: (afterDismiss?: () => void) => void;
  setDismissLocked: (locked: boolean) => void;
  openSheet: BottomSheetContextValue["openSheet"];
  props: SheetPropsMap[T];
}

export interface SheetDefinition<T extends SheetType> {
  component: ComponentType<SheetRenderProps<T>>;
  snapPoints?: (string | number)[];
  provider?: ComponentType<SheetRenderProps<T> & { children: ReactNode }>;
  enableDynamicSizing?: boolean;
  enablePanDownToClose?: boolean;
  /**
   * Who keeps the sheet's inputs above the keyboard. "sheet" (default): the
   * sheet lifts itself, with the keyboard bridge repairing Android's keyboard
   * events. "self": the content does it (the AI chat), and the sheet stays put.
   */
  keyboardHandling?: "sheet" | "self";
  /** Keyboard dismissal is needed only for sheets that can open from text input flows. */
  dismissKeyboardOnOpen?: boolean;
  /**
   * What happens to a sheet already on screen when this one opens. gorhom's
   * default, "switch", slides the other sheet away until this one closes. A
   * sheet that edits one field of a form sheet beneath it uses "push" instead,
   * so the form stays where it is and this sheet opens on top of it.
   */
  stackBehavior?: "switch" | "push" | "replace";
}

export type SheetRegistry = {
  [K in SheetType]: SheetDefinition<K>;
};

export interface BackdropFactoryParams {
  closeSheet: (afterDismiss?: () => void) => void;
}

/**
 * Stable for the app's lifetime, so screens that open sheets do not re-render
 * when one opens or closes. Whether one is open: useIsBottomSheetOpen.
 */
export interface BottomSheetContextValue {
  openSheet: <T extends SheetType>(type: T, props: SheetPropsMap[T]) => void;
  closeSheet: () => void;
}

export interface ActiveSheetEntry<T extends SheetType = SheetType> {
  id: string;
  type: T;
  props: SheetPropsMap[T];
}

export type CreateBackdrop = (
  params: BackdropFactoryParams,
) => (props: BottomSheetBackdropProps) => ReactElement;
