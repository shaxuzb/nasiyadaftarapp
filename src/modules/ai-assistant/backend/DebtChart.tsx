import React, { memo, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import { MONTH_SHORT_KEYS } from "../../../i18n/calendarLabels";
import { formatLocalizedNumber } from "../../../i18n/formatters";
import { ms } from "../../../theme/scale";
import { parseDateOnly } from "../../../utils/dateOnly";
import type { AnalysisInsight, DebtPoint } from "./aiContract";
import { apart, columns, debtLines, dots, inUnit, strips, type AmountUnit, type Spot } from "./chartMath";

const PLOT = ms(132);
const LINE = 2.5;
const DOT = 3;
/** Room for the marks at the edges, and for the amounts beside the lines' ends. */
const EDGE = ms(8);
const LABELS = ms(50);
const LABEL_HEIGHT = ms(18);

/** The debt month by month, then where it goes as things are and where it could. */
export const DebtChart = memo(function DebtChart({
  history,
  forecast,
  unit,
}: {
  history: DebtPoint[];
  forecast: NonNullable<AnalysisInsight["forecast"]>;
  unit: AmountUnit;
}) {
  const theme = useTheme();
  const { t, locale } = useTranslation();
  const [width, setWidth] = useState(0);
  const plotWidth = Math.max(0, width - EDGE - LABELS);
  const lines = useMemo(
    () => debtLines(history, forecast, { width: plotWidth, height: PLOT - EDGE }),
    [forecast, history, plotWidth],
  );
  const now = lines.past[lines.today];
  const last = (points: Spot[]) => points[points.length - 1];
  const amount = (points: DebtPoint[]) => formatLocalizedNumber(inUnit(points[points.length - 1].amount, unit), locale);
  const [paceY, planY] = lines.plan.length
    ? apart(last(lines.pace).y, last(lines.plan).y, LABEL_HEIGHT, PLOT - EDGE)
    : [last(lines.pace).y, 0];
  // Every month's name would not fit over a long history.
  const every = Math.ceil(lines.dates.length / 9);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("ai.analysis.chart")}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={styles.root}
    >
      {plotWidth > 0 ? (
        <>
          <View style={[styles.plot, { left: EDGE, width: plotWidth }]}>
            <View style={[styles.ahead, { left: now.x, right: 0, backgroundColor: theme.surfaceElevated }]} />
            {columns(lines.past, 3).map(({ x, y }) => (
              <View key={x} style={[styles.shade, { left: x, width: Math.min(3, now.x - x), top: y, backgroundColor: theme.primary }]} />
            ))}
            <View style={[styles.floor, { backgroundColor: theme.border }]} />
            {strips(lines.past).map(({ x, y, length, angle }) => (
              <View
                key={x}
                style={[
                  styles.strip,
                  {
                    width: length + LINE,
                    left: x - (length + LINE) / 2,
                    top: y - LINE / 2,
                    backgroundColor: theme.primary,
                    transform: [{ rotate: `${angle}rad` }],
                  },
                ]}
              />
            ))}
            <Dotted line={lines.pace} color={theme.debtColor} />
            {lines.plan.length ? <Dotted line={lines.plan} color={theme.paymentColor} /> : null}
            <Mark spot={now} size={11} color={theme.primary} border={theme.inputBackground} />
          </View>
          <Text style={[styles.end, { top: paceY + EDGE - LABEL_HEIGHT / 2, color: theme.debtColor }]} numberOfLines={1}>
            {amount(forecast.pace)}
          </Text>
          {lines.plan.length ? (
            <Text style={[styles.end, { top: planY + EDGE - LABEL_HEIGHT / 2, color: theme.paymentColor }]} numberOfLines={1}>
              {amount(forecast.plan)}
            </Text>
          ) : null}
          {lines.dates.map(({ x, date }, index) => {
            const month = parseDateOnly(date)?.getMonth();
            if (month === undefined || (index - lines.today) % every !== 0) return null;
            return (
              <Text
                key={date}
                style={[styles.month, { left: x + EDGE - MONTH / 2, color: index === lines.today ? theme.text : theme.textSecondary }]}
                numberOfLines={1}
              >
                {t(MONTH_SHORT_KEYS[month])}
              </Text>
            );
          })}
        </>
      ) : null}
    </View>
  );
});

function Dotted({ line, color }: { line: Spot[]; color: string }) {
  return (
    <>
      {dots(line, 7).map(({ x, y }) => (
        <View key={x} style={[styles.dot, { left: x - DOT / 2, top: y - DOT / 2, backgroundColor: color }]} />
      ))}
      <Mark spot={line[line.length - 1]} size={8} color={color} />
    </>
  );
}

function Mark({ spot, size, color, border }: { spot: Spot; size: number; color: string; border?: string }) {
  return (
    <View
      style={{
        position: "absolute",
        left: spot.x - size / 2,
        top: spot.y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        borderWidth: border ? 2 : 0,
        borderColor: border,
      }}
    />
  );
}

const MONTH = ms(40);

const styles = StyleSheet.create({
  root: { height: PLOT + ms(24) },
  plot: { position: "absolute", top: EDGE, height: PLOT - EDGE },
  ahead: { position: "absolute", top: -EDGE / 2, bottom: 0, borderRadius: ms(6) },
  shade: { position: "absolute", bottom: 0, opacity: 0.14 },
  floor: { position: "absolute", left: 0, right: 0, bottom: 0, height: 1 },
  strip: { position: "absolute", height: LINE, borderRadius: LINE / 2 },
  dot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2 },
  end: { position: "absolute", right: 0, width: LABELS - ms(9), height: LABEL_HEIGHT, fontSize: ms(13), lineHeight: LABEL_HEIGHT, fontWeight: "700" },
  month: { position: "absolute", bottom: 0, width: MONTH, textAlign: "center", fontSize: ms(12), lineHeight: ms(16) },
});
