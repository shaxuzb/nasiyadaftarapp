import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardController } from "react-native-keyboard-controller";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AppInput } from "../../../components/AppInput";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { useTheme } from "../../../hooks/useTheme";
import { useSheetFrameStyle } from "../../../hooks/useSheetFrameStyle";
import { useDismissSheetOnAppLock } from "../../../bottom-sheet/useDismissSheetOnAppLock";
import { useToast } from "../../../context/ToastContext";
import { useBottomSheetBackHandler } from "../../../bottom-sheet";
import { AndroidSheetKeyboardBridge } from "../../../bottom-sheet/AndroidSheetKeyboardBridge";
import { PhoneNumberInput } from "../../phone/components/PhoneNumberInput";
import { useAccountPhoneCountry } from "../../phone/hooks/useAccountPhoneCountry";
import {
  isOptionalPhoneValid,
  phoneFromStored,
  readPhoneInput,
  toE164,
  type PhoneValue,
} from "../../phone/utils/phoneNumber";
import { hapticSuccess } from "../../../utils/haptics";
import { useContactPicker } from "../hooks/useContactPicker";
import type { ClientUpdateRequest, Customer } from "../types";
import type { AppTheme } from "../../../types";
import { getLocalizedApiErrorMessage, useTranslation } from "../../../i18n";
import { ms } from "../../../theme/scale";

interface Props {
  customer: Customer;
  ready?: boolean;
  dataState?: "ready" | "loading" | "error";
  onSave: (payload: ClientUpdateRequest) => Promise<void>;
  onClose: () => void;
}

export function CustomerEditSheet({
  customer,
  ready = true,
  dataState = "ready",
  onSave,
  onClose,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { showToast } = useToast();
  const sheet = useRef<BottomSheetModal>(null);
  const sheetFrame = useSheetFrameStyle();
  // Must not stay open on top of the PIN screen, and must not be "closed"
  // while it is not open: see useDismissSheetOnAppLock.
  const sheetControls = useDismissSheetOnAppLock(sheet);
  const phoneRef = useRef<TextInput>(null);
  const noteRef = useRef<TextInput>(null);
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(customer.fullName);
  // A customer without a number starts on the account's own country.
  const accountCountry = useAccountPhoneCountry();
  const [phone, setPhone] = useState<PhoneValue>(() =>
    phoneFromStored(customer.phone, accountCountry),
  );
  const [phoneError, setPhoneError] = useState<string>();
  const [note, setNote] = useState(customer.note ?? "");
  const previousDataState = useRef(dataState);
  const pickContact = useContactPicker();
  // The phone is optional, as it is when a customer is added: empty is a
  // valid value, and clearing the field removes the number. Only a number
  // that was started and left unfinished is an error. Compared as stored,
  // so a number saved in an older form is not taken for a change.
  const changed =
    name.trim() !== customer.fullName ||
    toE164(phone) !== toE164(phoneFromStored(customer.phone, accountCountry)) ||
    note.trim() !== (customer.note ?? "").trim();
  const handlePhoneChange = useCallback((value: PhoneValue) => {
    setPhone(value);
    setPhoneError(undefined);
  }, []);

  useEffect(() => {
    if (previousDataState.current !== "ready" && dataState === "ready") {
      setName(customer.fullName);
      setPhone(phoneFromStored(customer.phone, accountCountry));
      setPhoneError(undefined);
      setNote(customer.note ?? "");
    }
    previousDataState.current = dataState;
  }, [accountCountry, customer, dataState]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => sheetControls.present());
    return () => cancelAnimationFrame(frame);
  }, [sheetControls]);
  const close = useCallback(() => {
    if (submitting.current) return;
    void KeyboardController.dismiss();
    sheetControls.dismiss();
  }, [sheetControls]);
  useBottomSheetBackHandler(true, close);
  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.4}
        pressBehavior={saving ? "none" : "close"}
      />
    ),
    [saving],
  );

  async function fillFromContact() {
    phoneRef.current?.blur();
    const contact = await pickContact();
    if (!contact) return;
    // What the contact has replaces its field; what it lacks stays as it is.
    if (contact.fullName) setName(contact.fullName);
    // A number saved with its "+" brings its own country.
    if (contact.phone) setPhone(readPhoneInput(contact.phone, phone.country));
    setPhoneError(undefined);
    showToast(t("customers.contactsFilled"), "success");
  }

  async function save() {
    if (submitting.current || !ready || dataState !== "ready") return;
    if (!isOptionalPhoneValid(phone)) {
      setPhoneError(t("transactions.phoneIncomplete"));
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      await onSave({
        fullName: name.trim().replace(/\s+/g, " "),
        phoneNumber: toE164(phone),
        // Empty clears the note; spaces alone count as empty.
        note: note.trim(),
      });
      void KeyboardController.dismiss();
      hapticSuccess();
      showToast(t("transactions.updated"), "success");
      sheetControls.dismiss();
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, "transactions.updateError", t),
        "error",
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <BottomSheetModal
      ref={sheet}
      // A centred column on a tablet, like the screen behind it.
      style={sheetFrame}
      enableDynamicSizing
      maxDynamicContentSize={Math.max(1, height - insets.top - 24)}
      topInset={insets.top}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustPan"
      enableBlurKeyboardOnGesture
      enablePanDownToClose={!saving}
      enableContentPanningGesture={false}
      enableHandlePanningGesture={!saving}
      backdropComponent={backdrop}
      onDismiss={() => {
        sheetControls.handleDismissed();
        void KeyboardController.dismiss();
        onClose();
      }}
      backgroundStyle={styles.background}
      handleIndicatorStyle={{ backgroundColor: theme.textMuted }}
    >
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        <AndroidSheetKeyboardBridge />
        <View style={styles.header}>
          <Text style={styles.title}>{t("transactions.editTitle")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("transactions.close")}
            disabled={saving}
            onPress={close}
            style={styles.close}
          >
            <Ionicons name="close" size={22} color={theme.textSecondary} />
          </Pressable>
        </View>
        <AppInput
          variant="sheet"
          compact
          label={t("customers.name")}
          value={name}
          onChangeText={setName}
          editable={!saving}
          autoCapitalize="words"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <PhoneNumberInput
          variant="sheet"
          compact
          inputRef={phoneRef}
          label={t("customers.phoneOptional")}
          value={phone}
          onChange={handlePhoneChange}
          editable={!saving}
          error={phoneError}
          submitBehavior="submit"
          onSubmitEditing={() => noteRef.current?.focus()}
          trailingAccessory={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("customers.contactPicker")}
              accessibilityHint={t("customers.contactPickerHint")}
              disabled={saving}
              hitSlop={4}
              onPress={() => void fillFromContact()}
              style={({ pressed }) => [
                styles.contactPicker,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="people-outline" size={23} color={theme.primary} />
            </Pressable>
          }
        />
        {/* One line, like the fields above: the note is short, and the sheet
            stays small. */}
        <AppInput
          inputRef={noteRef}
          variant="sheet"
          compact
          label={t("transactions.note")}
          value={note}
          onChangeText={setNote}
          placeholder={t("organization.notePlaceholder")}
          editable={!saving}
          maxLength={500}
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
        {dataState === "loading" ? (
          <View style={styles.dataStatus}>
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={styles.dataStatusText}>{t("common.loading")}</Text>
          </View>
        ) : dataState === "error" ? (
          <Text style={styles.dataError}>
            {t("transactions.dataLoadError")}
          </Text>
        ) : null}
        <PrimaryButton
          label={t("common.save")}
          onPress={save}
          loading={saving || dataState === "loading"}
          disabled={
            !ready ||
            dataState !== "ready" ||
            !changed ||
            !isOptionalPhoneValid(phone)
          }
        />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    background: { backgroundColor: theme.surface, borderRadius: ms(26) },
    content: { paddingHorizontal: ms(14), gap: ms(14) },
    header: { flexDirection: "row", alignItems: "center" },
    title: { flex: 1, color: theme.text, fontSize: ms(19), fontWeight: "700" },
    close: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
    },
    // The same button as when a customer is added.
    contactPicker: {
      width: ms(41),
      height: ms(41),
      marginRight: -ms(7),
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.7 },
    dataStatus: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
    },
    dataStatusText: { color: theme.textMuted, fontSize: ms(12) },
    dataError: { color: theme.dangerColor, fontSize: ms(12) },
  });
