import React, { useMemo, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Appear } from "../../../components/motion/Appear";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import { MONTH_SHORT_KEYS } from "../../../i18n/calendarLabels";
import { formatLocalizedNumber } from "../../../i18n/formatters";
import type { AppTheme } from "../../../types";
import { ms } from "../../../theme/scale";
import { getInitials } from "../../../utils";
import { parseDateOnly, todayDateOnly } from "../../../utils/dateOnly";
import { useMoney } from "../../currency/hooks/useMoney";
import { AiMark } from "../components/AiVisuals";
import { readableAmounts, type AnalysisLevel, type AnalysisOverview, type AttentionClient, type DebtMetrics, type Finding } from "./aiContract";
import { amountUnit, inUnit, nextLate, type AmountUnit, type NextLate } from "./chartMath";
import { DebtChart } from "./DebtChart";
import type { useContact } from "./useContact";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
type Contact = ReturnType<typeof useContact>;

/** From here a full number no longer fits its tile. */
const LONG_AMOUNT = 100_000_000;
const MAX_LATE_DAYS = 4;

/**
 * What the server has worked out itself: how much, where it is going, what
 * stands out and who to talk to. Each part is there only when there is
 * something to say.
 */
export function AnalysisFigures({
  metrics,
  overview,
  shop,
  outlook,
  contact,
  priorityCount,
  onOpenList,
}: {
  metrics: DebtMetrics;
  overview: AnalysisOverview | null;
  shop: boolean;
  /** Where the debt is heading, in the assistant's words. */
  outlook: string;
  contact: Contact;
  /** How many to talk to first; null until it is known. */
  priorityCount: number | null;
  onOpenList(): void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const money = useMoney();
  const today = todayDateOnly();
  const insight = overview?.insight ?? null;
  const next = shop ? null : nextLate(metrics, overview, today);
  const late = shop ? (overview?.attentionClients ?? []) : [];
  const lateCount = Math.max(late.length, shop ? (metrics.overdueDebtorCount ?? 0) : 0);
  const undated = overview && (overview.overdueWithoutDueDate > 0 || overview.openWithoutDueDate > 0) ? overview.assumedTermDays : null;
  const read = (line: string) => readableAmounts(line, money.currencyCode, money.format);

  return (
    <>
      <Appear order={1}>
        <Tiles metrics={metrics} overview={overview} shop={shop} next={next} styles={styles} theme={theme} />
      </Appear>

      <Trend overview={overview} shop={shop} next={next} today={today} outlook={outlook} read={read} styles={styles} theme={theme} />

      <Findings overview={overview} records={metrics.transactionCount} read={read} styles={styles} theme={theme} />

      {late.length === 1 && lateCount === 1 ? (
        <Appear order={4}>
          <LateClient person={late[0]} contact={contact} styles={styles} theme={theme} />
        </Appear>
      ) : lateCount > 0 ? (
        <Appear order={4}>
          <Pressable accessibilityRole="button" onPress={onOpenList} style={({ pressed }) => [styles.button, styles.primary, pressed && styles.dim]}>
            <Text style={styles.primaryText}>
              {priorityCount ? t("ai.analysis.talkTo", { count: priorityCount }) : t("ai.analysis.seeLate")}
            </Text>
          </Pressable>
        </Appear>
      ) : null}

      {shop ? null : <PayingHistory metrics={metrics} habit={overview?.habit ?? ""} styles={styles} theme={theme} />}

      {undated ? <Text style={styles.small}>{t("ai.analysis.termNote", { days: undated })}</Text> : null}
      {insight && !insight.forecast && metrics.totalDebt > 0 ? <Text style={styles.small}>{t("ai.analysis.noForecast")}</Text> : null}
    </>
  );
}

type Styles = ReturnType<typeof createStyles>;

const levelColor = (theme: AppTheme): Record<AnalysisLevel, string> => ({
  good: theme.paymentColor,
  attention: theme.warningColor,
  danger: theme.debtColor,
});

/** "4 yan": the year is plain from where it stands. */
function useShortDay() {
  const { t } = useTranslation();
  return (value: string) => {
    const date = parseDateOnly(value);
    return date ? `${date.getDate()} ${t(MONTH_SHORT_KEYS[date.getMonth()])}` : value;
  };
}

/** "228,4 mln", or the number itself where there is no unit. */
function useShortAmount() {
  const { t, locale } = useTranslation();
  return (amount: number, unit: AmountUnit) => {
    const number = formatLocalizedNumber(inUnit(amount, unit), locale);
    return unit ? t(`ai.analysis.${unit}`, { amount: number }) : number;
  };
}

function Tiles({
  metrics,
  overview,
  shop,
  next,
  styles,
  theme,
}: {
  metrics: DebtMetrics;
  overview: AnalysisOverview | null;
  shop: boolean;
  next: NextLate | null;
  styles: Styles;
  theme: AppTheme;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  const short = useShortAmount();
  const day = useShortDay();
  const late = Math.max(0, metrics.overdueAmount);
  const flow = shop ? (overview?.flow ?? null) : null;
  // A first month has nothing to be compared with: the findings speak of it.
  const months = flow && flow.issuedBefore + flow.paidBefore > 0 ? flow : null;
  // All tiles are written one way, so that they can be compared.
  const long = Math.max(metrics.totalDebt, months?.paid ?? 0, months?.issued ?? 0) >= LONG_AMOUNT;
  const say = (amount: number) => short(amount, long ? "million" : null);
  const under = (...parts: (string | false | null)[]) => [!long && money.label, ...parts].filter(Boolean).join(" · ");
  const clients = (count: number | null) => (shop && count ? t("ai.analysis.inClients", { count }) : null);
  const change = (percent: number | null) =>
    percent && Math.round(percent)
      ? t(percent > 0 ? "ai.analysis.more" : "ai.analysis.less", { percent: Math.abs(Math.round(percent)) })
      : t("ai.analysis.monthSoFar");

  const tiles: { label: string; value: string; note: string; color?: string }[] = [
    { label: t("ai.analysis.totalDebt"), value: say(metrics.totalDebt), note: under(clients(metrics.debtorCount)) },
    next
      ? {
          label: t("ai.analysis.lateIn"),
          value: t("ai.analysis.days", { count: next.daysLeft }),
          note: t("ai.analysis.until", { date: day(next.date) }),
          color: theme.warningColor,
        }
      : {
          label: t("ai.analysis.overdue"),
          value: say(late),
          note: under(
            late > 0 && clients(metrics.overdueDebtorCount),
            late > 0 && !shop && metrics.maxOverdueDays ? t("ai.analysis.days", { count: metrics.maxOverdueDays }) : null,
            late > 0 && long && metrics.totalDebt > 0 ? `${Math.round((late / metrics.totalDebt) * 100)}%` : null,
          ),
          color: late > 0 ? theme.debtColor : theme.paymentColor,
        },
    ...(months
      ? [
          {
            label: t("ai.analysis.paidMonth"),
            value: say(months.paid),
            note: change(months.paidChange),
            color: months.paidChange ? (months.paidChange > 0 ? theme.paymentColor : theme.debtColor) : undefined,
          },
          // More given out is neither good nor bad news.
          { label: t("ai.analysis.issuedMonth"), value: say(months.issued), note: change(months.issuedChange) },
        ]
      : []),
  ];
  return (
    <View style={styles.tiles}>
      {tiles.map(({ label, value, note, color }) => (
        <View key={label} style={styles.tile} accessible>
          <Text style={styles.small}>{label}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
          {note ? <Text style={[styles.small, color ? { color } : null]}>{note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Where the debt goes: the chart, or with little history, what turns late and when. */
function Trend({
  overview,
  shop,
  next,
  today,
  outlook,
  read,
  styles,
  theme,
}: {
  overview: AnalysisOverview | null;
  shop: boolean;
  next: NextLate | null;
  today: string;
  outlook: string;
  read(line: string): string;
  styles: Styles;
  theme: AppTheme;
}) {
  const { t } = useTranslation();
  const money = useMoney();
  const short = useShortAmount();
  const day = useShortDay();
  const insight = overview?.insight;
  if (!insight) return null;
  const { history, forecast } = insight;
  const said = outlook ? <Text style={styles.outlook}>{outlook}</Text> : null;

  if (forecast) {
    const { pace, paceText, plan, planText, planMonthlyPayment, planTopDebtors } = forecast;
    const unit = amountUnit(Math.max(...[...history, ...pace, ...plan].map(({ amount }) => amount)));
    const counted = unit ? t(`ai.analysis.${unit}`, { amount: "" }).trim() : "";
    const ways = [
      { key: "pace", title: t("ai.analysis.pace"), note: paceText, line: pace, color: theme.debtColor },
      {
        key: "plan",
        title:
          shop && planTopDebtors
            ? t("ai.analysis.planTop", { count: planTopDebtors })
            : !shop && planMonthlyPayment
              ? t("ai.analysis.planMonthly", { amount: money.format(planMonthlyPayment) })
              : t("ai.analysis.planAny"),
        note: planText,
        line: plan,
        color: theme.paymentColor,
      },
    ].filter(({ line }) => line.length);
    return (
      <Appear order={2} style={styles.card}>
        <CardHead title={t(shop ? "ai.analysis.trendShop" : "ai.analysis.trendClient")} note={`${counted} ${money.label}`.trim()} styles={styles} />
        <DebtChart history={history} forecast={forecast} unit={unit} />
        {ways.map(({ key, title, note, line, color }) => (
          <View key={key} style={styles.way}>
            <View style={styles.key}>
              {[0, 1, 2].map((dot) => (
                <View key={dot} style={[styles.keyDot, { backgroundColor: color }]} />
              ))}
            </View>
            <View style={styles.flex}>
              <Text style={styles.text}>{title}</Text>
              {note ? <Text style={styles.small}>{read(note)}</Text> : null}
            </View>
            <Text style={[styles.value, { color }]}>{short(line[line.length - 1].amount, unit)}</Text>
          </View>
        ))}
        {said}
      </Appear>
    );
  }

  if (next) {
    if (!next.term) return null;
    return (
      <Appear order={2} style={styles.card}>
        <CardHead title={t("ai.analysis.term", { count: next.term.days })} note={day(next.date)} styles={styles} />
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(next.term.gone * 100)}%`, backgroundColor: theme.warningColor }]} />
        </View>
        <Text style={styles.small}>{t("ai.analysis.daysLeft", { count: next.daysLeft })}</Text>
        {said}
      </Appear>
    );
  }

  const days = insight.overdueIfUnpaid.slice(0, MAX_LATE_DAYS);
  const most = Math.max(0, ...days.map(({ amount }) => amount));
  // One day alone is what the tile above already says.
  if (days.length < 2 || most <= 0) return null;
  const long = most >= LONG_AMOUNT;
  return (
    <Appear order={2} style={styles.card}>
      <CardHead title={t("ai.analysis.trendLate")} note={money.label} styles={styles} />
      {days.map(({ date, amount }) => (
        <View key={date} style={styles.late} accessible>
          <Text style={[styles.small, styles.lateDay]}>{date <= today ? t("calendar.today") : day(date)}</Text>
          <View style={[styles.track, styles.flex]}>
            <View style={[styles.fill, { width: `${Math.round((amount / most) * 100)}%`, backgroundColor: theme.debtColor }]} />
          </View>
          <Text style={[styles.lateAmount]}>{short(amount, long ? "million" : null)}</Text>
        </View>
      ))}
      {said}
    </Appear>
  );
}

function CardHead({ title, note, mark, styles }: { title: string; note: string; mark?: boolean; styles: Styles }) {
  return (
    <View style={styles.head}>
      {mark ? <AiMark size={26} /> : null}
      <Text style={[styles.heading, styles.flex]} accessibilityRole="header">{title}</Text>
      {note ? <Text style={styles.small}>{note}</Text> : null}
    </View>
  );
}

/** What stands out. A server that sends no findings still has its warnings. */
function Findings({
  overview,
  records,
  read,
  styles,
  theme,
}: {
  overview: AnalysisOverview | null;
  records: number | null;
  read(line: string): string;
  styles: Styles;
  theme: AppTheme;
}) {
  const { t } = useTranslation();
  const colors = levelColor(theme);
  const findings: Finding[] = overview?.insight?.findings.length
    ? overview.insight.findings
    : (overview?.signals ?? []).map((title) => ({ title, text: "", value: "", valueLabel: "", level: "attention", bars: [] }));
  if (!findings.length) return null;
  return (
    <Appear order={3} style={[styles.card, styles.findings]}>
      <CardHead mark title={t("ai.analysis.found")} note={records ? t("ai.analysis.records", { count: records }) : ""} styles={styles} />
      <View>
        {findings.map(({ title, text, value, valueLabel, level, bars }, index) => (
          <View key={`${index}${title}`} style={styles.finding}>
            <View style={[styles.flex, styles.findingWords]}>
              <Text style={styles.findingTitle}>{read(title)}</Text>
              {text ? <Text style={styles.small}>{read(text)}</Text> : null}
            </View>
            {bars.length ? (
              <Bars bars={bars} color={colors[level]} styles={styles} />
            ) : value ? (
              <View style={styles.findingValue}>
                <Text style={[styles.big, { color: colors[level] }]}>{read(value)}</Text>
                {valueLabel ? <Text style={styles.small}>{valueLabel}</Text> : null}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </Appear>
  );
}

/** The latest one carries the colour: it is the one the words are about. */
function Bars({ bars, color, styles }: { bars: number[]; color: string; styles: Styles }) {
  const most = Math.max(1, ...bars);
  return (
    <View style={styles.bars}>
      {bars.map((bar, index) => (
        <View key={index} style={styles.barColumn}>
          <Text style={styles.barText}>{Math.round(bar)}</Text>
          <View
            style={[styles.bar, { height: Math.max(ms(4), (bar / most) * ms(32)) }, index === bars.length - 1 ? { backgroundColor: color } : null]}
          />
        </View>
      ))}
    </View>
  );
}

/** The only one who is late: reached from here, with no list in between. */
function LateClient({ person, contact, styles, theme }: { person: AttentionClient; contact: Contact; styles: Styles; theme: AppTheme }) {
  const { t } = useTranslation();
  const money = useMoney();
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" onPress={() => contact.open(person.id)} style={({ pressed }) => [styles.person, pressed && styles.dim]}>
        <View style={styles.avatar}>
          <Text style={styles.initials}>{getInitials({ id: person.id, fullName: person.fullName, phone: "" })}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{person.fullName}</Text>
          <Text style={styles.small}>
            {[
              person.maxOverdueDays ? t("ai.analysis.lateDays", { count: person.maxOverdueDays }) : "",
              person.neverPaid ? t("ai.analysis.neverPaid") : "",
              person.newDebtWhileOverdue ? t("ai.analysis.newDebt") : "",
            ].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Text style={[styles.value, { color: theme.debtColor }]}>{money.format(person.overdueAmount)}</Text>
      </Pressable>
      <ContactButtons id={person.id} contact={contact} sms />
    </View>
  );
}

/** Calling comes first; the SMS is there for those who may send one. */
export function ContactButtons({ id, phone, contact, sms }: { id: number; phone?: string; contact: Contact; sms: boolean }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  if (phone !== undefined && !phone.trim()) return <Text style={styles.small}>{t("customers.phoneMissing")}</Text>;
  return (
    <View style={styles.buttons}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: contact.reaching === "call" }}
        disabled={contact.reaching !== null}
        onPress={() => void contact.call(id, phone)}
        style={({ pressed }) => [styles.button, styles.primary, styles.flex, pressed && styles.dim]}
      >
        {contact.reaching === "call" ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="call-outline" size={18} color="#FFFFFF" />}
        <Text style={styles.primaryText} numberOfLines={1}>{t("ai.analysis.call")}</Text>
      </Pressable>
      {sms && contact.canSms ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: contact.reaching === "sms" }}
          disabled={contact.reaching !== null}
          onPress={() => void contact.smsTo(id, phone)}
          style={({ pressed }) => [styles.button, styles.secondary, styles.flex, pressed && styles.dim]}
        >
          {contact.reaching === "sms" ? <ActivityIndicator size="small" color={theme.text} /> : <Ionicons name="chatbox-outline" size={18} color={theme.text} />}
          <Text style={styles.secondaryText} numberOfLines={1}>{t("ai.analysis.sms")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function PayingHistory({ metrics, habit, styles, theme }: { metrics: DebtMetrics; habit: string; styles: Styles; theme: AppTheme }) {
  const { t } = useTranslation();
  const { onTimeRepaymentRate: onTime, lastPaymentDaysAgo: ago } = metrics;
  const rows: { icon: IconName; label: string; value?: string; note?: string }[] = [];
  if (habit) rows.push({ icon: "repeat-outline", label: t("ai.analysis.habit"), note: habit });
  if (onTime !== null) rows.push({ icon: "card-outline", label: t("ai.analysis.onTime"), value: `${Math.round(onTime * 100)}%` });
  if (ago !== null) {
    rows.push({ icon: "calendar-outline", label: t("ai.analysis.lastPaid"), value: ago > 0 ? t("ai.analysis.daysAgo", { count: ago }) : t("calendar.today") });
  }
  if (!rows.length) return null;
  return (
    <Appear order={4}>
      <Text style={styles.heading} accessibilityRole="header">{t("ai.analysis.history")}</Text>
      {rows.map(({ icon, label, value, note }) => (
        <View key={label} style={styles.row}>
          <View style={styles.badge}>
            <Ionicons name={icon} size={20} color={theme.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.name}>{label}</Text>
            {note ? <Text style={styles.small}>{note}</Text> : null}
          </View>
          {value ? <Text style={styles.value}>{value}</Text> : null}
        </View>
      ))}
    </Appear>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    dim: { opacity: 0.7 },
    small: { fontSize: ms(13), lineHeight: ms(18), color: theme.textSecondary },
    text: { fontSize: ms(15), lineHeight: ms(20), color: theme.text },
    value: { fontSize: ms(15), lineHeight: ms(20), fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
    tiles: { flexDirection: "row", flexWrap: "wrap", gap: ms(8) },
    tile: { flexGrow: 1, flexBasis: "45%", minWidth: 0, gap: ms(3), paddingHorizontal: ms(13), paddingVertical: ms(12), borderRadius: ms(16), backgroundColor: theme.inputBackground },
    amount: { fontSize: ms(21), lineHeight: ms(26), fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
    card: { gap: ms(11), padding: ms(14), borderRadius: ms(20), backgroundColor: theme.inputBackground },
    head: { flexDirection: "row", alignItems: "center", gap: ms(9) },
    heading: { fontSize: ms(16), lineHeight: ms(21), fontWeight: "700", color: theme.text },
    way: { flexDirection: "row", alignItems: "flex-start", gap: ms(11) },
    key: { width: ms(18), flexDirection: "row", justifyContent: "space-between", marginTop: ms(9) },
    keyDot: { width: 3, height: 3, borderRadius: 1.5 },
    outlook: { fontSize: ms(15), lineHeight: ms(22), color: theme.text },
    track: { height: ms(12), borderRadius: ms(6), overflow: "hidden", backgroundColor: theme.border },
    fill: { height: "100%", borderRadius: ms(6) },
    late: { flexDirection: "row", alignItems: "center", gap: ms(10) },
    lateDay: { width: ms(52) },
    lateAmount: { minWidth: ms(74), textAlign: "right", fontSize: ms(14), lineHeight: ms(19), fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
    findings: { paddingBottom: ms(3) },
    finding: { flexDirection: "row", alignItems: "center", gap: ms(12), paddingVertical: ms(13), borderTopWidth: 1, borderTopColor: theme.border },
    findingWords: { gap: ms(4) },
    findingTitle: { fontSize: ms(15), lineHeight: ms(20), fontWeight: "600", color: theme.text },
    findingValue: { maxWidth: "42%", alignItems: "flex-end" },
    big: { fontSize: ms(19), lineHeight: ms(24), fontWeight: "700", textAlign: "right", fontVariant: ["tabular-nums"] },
    bars: { flexDirection: "row", alignItems: "flex-end", gap: ms(6) },
    barColumn: { alignItems: "center", gap: ms(3) },
    barText: { fontSize: ms(12), lineHeight: ms(16), fontWeight: "700", color: theme.text },
    bar: { width: ms(22), borderRadius: ms(5), backgroundColor: `${theme.textMuted}66` },
    buttons: { flexDirection: "row", gap: ms(8) },
    button: { minHeight: ms(48), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: ms(8), paddingHorizontal: ms(12), borderRadius: ms(14) },
    primary: { backgroundColor: theme.primaryFill },
    primaryText: { flexShrink: 1, fontSize: ms(15), fontWeight: "600", color: "#FFFFFF" },
    secondary: { backgroundColor: theme.border },
    secondaryText: { flexShrink: 1, fontSize: ms(15), fontWeight: "600", color: theme.text },
    person: { flexDirection: "row", alignItems: "center", gap: ms(11) },
    avatar: { width: ms(42), height: ms(42), alignItems: "center", justifyContent: "center", borderRadius: ms(21), backgroundColor: theme.debtBg },
    initials: { fontSize: ms(14), fontWeight: "700", color: theme.debtColor },
    name: { fontSize: ms(16), lineHeight: ms(21), color: theme.text },
    row: { minHeight: ms(58), flexDirection: "row", alignItems: "center", gap: ms(11), paddingVertical: ms(9), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
    badge: { width: ms(38), height: ms(38), alignItems: "center", justifyContent: "center", borderRadius: ms(11), backgroundColor: theme.primaryLight },
  });
