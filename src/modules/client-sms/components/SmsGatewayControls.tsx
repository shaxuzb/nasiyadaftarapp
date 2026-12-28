import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../../hooks/useTheme";
import { getLocalizedApiErrorMessage, useTranslation } from "../../../i18n";
import { useToast } from "../../../context/ToastContext";
import { useConfirmDialog } from "../../../context/ConfirmDialogContext";
import { useSmsDevices, useClaimSmsDevice, useDeleteSmsDevice, useSmsProvider } from "../hooks/useSmsDevices";
import { SmsGatewayQrScanner } from "./SmsGatewayQrScanner";
import { SmsDeviceShops } from "./SmsDeviceShops";
import { ms } from "../../../theme/scale";

/** Embedded in "O'z telefonim"; intentionally NOT a separate device card. */
export function SmsGatewayControls({ onConnected }: { onConnected?: () => Promise<void> | void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirmDialog();
  // The settings screen around it polls; this reads the same data.
  const devices = useSmsDevices();
  const claim = useClaimSmsDevice();
  const remove = useDeleteSmsDevice();
  // Already loaded by the settings screen; read here to say in advance what
  // unlinking the last phone will do.
  const provider = useSmsProvider();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [code, setCode] = useState("");
  const busy = claim.isPending || remove.isPending;

  const scanned = useCallback((value: string) => {
    setCode(value); // QR data is the full input; do not guess an undocumented deep link format.
    setScannerOpen(false);
  }, []);

  const connect = async () => {
    const trimmed = code.trim();
    if (!trimmed || busy) return;
    try {
      await claim.mutateAsync({ code: trimmed });
      setCode("");
      await onConnected?.();
      showToast(t("smsSettings.deviceConnected"), "success");
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "smsSettings.deviceConnectError", t), "error");
    }
  };

  const disconnect = async (deviceCode: string) => {
    if (busy) return;
    const lastPhoneInUse =
      devices.data?.length === 1 && provider.data?.provider === "own_device";
    const accepted = await confirm({
      title: t("smsSettings.deviceRemoveTitle"),
      message: lastPhoneInUse
        ? t("smsSettings.deviceRemoveSwitchDescription")
        : t("smsSettings.deviceRemoveDescription"),
      confirmText: t("smsSettings.deviceRemove"),
      cancelText: t("common.cancel"),
    });
    if (!accepted) return;
    try {
      const { source } = await remove.mutateAsync(deviceCode);
      setCode("");
      if (source === "switched") {
        showToast(t("smsSettings.deviceRemovedSwitched"), "success");
      } else if (source === "failed") {
        showToast(t("smsSettings.deviceRemovedSwitchFailed"), "info");
      } else {
        showToast(t("smsSettings.deviceRemoved"), "success");
      }
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "smsSettings.deviceRemoveError", t), "error");
    }
  };

  return (
    <View style={styles.root}>
      {devices.isPending ? (
        <ActivityIndicator color={theme.primary} />
      ) : devices.isError ? (
        <Pressable accessibilityRole="button" onPress={() => void devices.refetch()} style={styles.retry}>
          <Text style={{ color: theme.dangerColor }}>{t("smsSettings.deviceLoadError")}</Text>
          <Text style={{ color: theme.primary }}>{t("smsSettings.autoReminderRetry")}</Text>
        </Pressable>
      ) : devices.data?.length ? (
        <View style={[styles.devices, { borderColor: theme.border }]}>
          {devices.data.map((device) => (
            <View key={device.deviceCode} style={styles.device}>
              <View style={styles.deviceHeading}>
                <Ionicons name="phone-portrait-outline" size={18} color={theme.primary} />
                <View style={styles.deviceName}>
                  <Text style={[styles.name, { color: theme.text }]}>
                    {device.name || device.deviceCode}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>{device.deviceCode}</Text>
                </View>
                <Text style={[styles.meta, { color: device.online === true ? theme.successColor : theme.textMuted }]}>
                  {device.online === null ? t("smsSettings.deviceUnknown") :
                    device.online ? t("smsSettings.deviceOnline") : t("smsSettings.deviceOffline")}
                </Text>
              </View>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {t("smsSettings.deviceBattery")}: {device.battery === null ? "—" : `${device.battery}%`}
              </Text>
              {device.canSend === false && device.unavailableReason ? <Text style={[styles.meta, { color: theme.warningColor }]}>{device.unavailableReason}</Text> : null}
              {device.sims.map((sim) => (
                <View key={sim.id} style={[styles.simQuota, { backgroundColor: theme.inputBackground }]}>
                  <Text style={[styles.simName, { color: theme.text }]}>
                    {sim.name || `SIM ${sim.slot + 1}`}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textSecondary }]}>
                    {t("smsSettings.usedNumbersToday", { count: sim.usedToday, limit: sim.dailyLimit })}
                  </Text>
                  <Text style={[styles.remaining, { color: theme.primary }]}>
                    {t("smsSettings.remainingNumbersToday", { count: sim.remainingToday })}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    {t("smsSettings.phoneDailyLimitHint")}
                  </Text>
                </View>
              ))}
              <SmsDeviceShops device={device} />
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void disconnect(device.deviceCode)}
                style={[styles.disconnect, { backgroundColor: theme.dangerFill, opacity: busy ? 0.5 : 1 }]}>
                {remove.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.disconnectText}>{t("smsSettings.deviceRemove")}</Text>}
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {!devices.isPending && !devices.isError && !devices.data?.length ? (
        <View style={styles.form}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>{t("smsSettings.deviceCodeLabel")}</Text>
          <View style={[styles.inputShell, { borderColor: theme.border, backgroundColor: theme.inputBackground }]}>
            <TextInput style={[styles.input, { color: theme.text }]}
              value={code} onChangeText={setCode} editable={!busy}
              autoCapitalize="characters" autoCorrect={false}
              placeholder="K7Q2-M9XD" placeholderTextColor={theme.textMuted}
              accessibilityLabel={t("smsSettings.deviceCodeLabel")} selectTextOnFocus />
            <Pressable accessibilityRole="button" accessibilityLabel={t("smsSettings.scanQr")}
              disabled={busy} onPress={() => setScannerOpen(true)} style={styles.scanIcon} hitSlop={5}>
              <Ionicons name="qr-code-outline" size={22} color={theme.primary} />
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" disabled={busy || !code.trim()} onPress={() => void connect()}
            style={[styles.connect, { backgroundColor: theme.primaryFill, opacity: busy || !code.trim() ? 0.45 : 1 }]}>
            {claim.isPending ? <ActivityIndicator color="#FFFFFF" /> :
              <Text style={styles.connectText}>{t("smsSettings.deviceConnect")}</Text>}
          </Pressable>
        </View>
      ) : null}
      {scannerOpen ? (
        <SmsGatewayQrScanner onRead={scanned} onClose={() => setScannerOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: ms(11) },
  devices: { borderTopWidth: 1, paddingTop: ms(11), gap: ms(11) },
  device: { gap: ms(7) },
  deviceHeading: { flexDirection: "row", alignItems: "center", gap: ms(9) },
  deviceName: { flex: 1, minWidth: 0, gap: ms(2) },
  name: { fontSize: ms(14), fontWeight: "700" },
  meta: { fontSize: ms(12) },
  simQuota: { borderRadius: ms(11), padding: ms(10), gap: ms(4) },
  simName: { fontSize: ms(12), fontWeight: "700" },
  remaining: { fontSize: ms(13), fontWeight: "800" },
  disconnect: { minHeight: ms(43), justifyContent: "center", alignItems: "center", borderRadius: ms(12), marginTop: ms(7) },
  disconnectText: { color: "#FFFFFF", fontWeight: "800", fontSize: ms(14) },
  form: { gap: ms(9), paddingTop: ms(4) },
  label: { fontSize: ms(12), fontWeight: "600" },
  inputShell: { minHeight: ms(43), flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: ms(12) },
  input: { flex: 1, minWidth: 0, paddingHorizontal: ms(11), minHeight: ms(42), fontSize: ms(14) },
  scanIcon: { width: ms(45), height: ms(43), alignItems: "center", justifyContent: "center" },
  connect: { minHeight: ms(42), alignItems: "center", justifyContent: "center", borderRadius: ms(12) },
  connectText: { color: "#FFFFFF", fontSize: ms(14), fontWeight: "700" },
  retry: { gap: ms(6), minHeight: ms(42), justifyContent: "center" },
});
