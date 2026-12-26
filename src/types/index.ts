export type {
  Transaction,
  TransactionType,
} from "../modules/transactions/types";
export type { Customer } from "../modules/clients/types";

export interface AppTheme {
  background: string;
  surface: string;
  surfaceElevated: string;
  primary: string;
  primaryLight: string;
  /** A filled button or switch; white reads on it in both themes. */
  primaryFill: string;
  secondary: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  inputBackground: string;
  debtColor: string;
  debtBg: string;
  debtFill: string;
  paymentColor: string;
  paymentBg: string;
  paymentFill: string;
  dangerColor: string;
  dangerFill: string;
  warningColor: string;
  warningBg: string;
  successColor: string;
  /** A card that stands out from the page: the shop, the AI. */
  hero: string;
  heroText: string;
  cardShadow: string;
  tabBar: string;
  tabBarBorder: string;
}

export type RootStackParamList = {
  MainTabs: undefined;
  CustomerDetail: { customerId: number };
  AccountSecurity: undefined;
  PinChange: undefined;
  /** Customers who were to pay back on `date` ("YYYY-MM-DD", today when absent). */
  DueClients: { date?: string; organizationId?: number } | undefined;
  /** "Tarix": deleted customers, purchases, the shop's changes. */
  History: undefined;
  DeletedClient: { clientId: number };
  /** `preselectedIds` opens with those customers ticked (from the due list). */
  ClientSms: { preselectedIds?: number[] } | undefined;
  ClientSmsHistory: undefined;
  SmsSettings: undefined;
  BlacklistSettings: undefined;
  Subscription: undefined;
  PaymentHistory: undefined;
  Notifications: { highlightId?: number } | undefined;
  NotificationSettings: undefined;
  /** `lessonId` opens on that lesson and starts it; without one the viewer picks. */
  VideoLessons: { lessonId?: string } | undefined;
  /** The same book in a browser: where it is and how to sign in there. */
  WebApp: undefined;
};

export type MainTabParamList = {
  Customers: undefined;
  Reports: undefined;
  ClientSms: undefined;
  Settings: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  PhoneAuthVerify: {
    phoneNumber: string;
    maskedPhone: string;
    /** Seconds until another code may be requested. */
    resendAfterSeconds: number;
  };
};

export type OrganizationStackParamList = {
  OrganizationSetup: undefined;
  OrganizationSelect: undefined;
  Subscription: undefined;
  PaymentHistory: undefined;
};
