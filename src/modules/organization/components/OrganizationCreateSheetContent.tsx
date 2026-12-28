import React, { useMemo, useState } from "react";
import { getOrganizationNameError } from "../utils/organizationNameError";
import {
  Keyboard,
  ScrollViewProps,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  KeyboardAwareScrollView,
} from "react-native-keyboard-controller";

import { AppInput } from "../../../components/AppInput";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { useTheme } from "../../../hooks/useTheme";
import {
  isOfferAcceptedForOrganization,
  type OrganizationOfferConsent,
} from "../../offer/utils/offer";
import { OrganizationRequest } from "../types";
import { OfferConsent } from "./OfferConsent";
import { AppTheme } from "../../../types";
import { useTranslation } from "../../../i18n";
import { ms } from "../../../theme/scale";

const KeyboardBottomSheetScrollView =
  BottomSheetScrollView as unknown as React.ComponentType<ScrollViewProps>;

interface Props {
  closeSheet: () => void;
  onSubmit: (payload: OrganizationRequest) => Promise<void>;
  /** What this form shows and sends about the public offer. */
  offerConsent: OrganizationOfferConsent;
  /** The answer about the offer is still on its way; creating waits for it. */
  offerLoading: boolean;
}

export function OrganizationCreateSheetContent({
  closeSheet,
  onSubmit,
  offerConsent,
  offerLoading,
}: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [offerAccepted, setOfferAccepted] = useState(false);
  // Where the checkbox is shown, it has to be ticked.
  const waitingForOffer =
    offerLoading || (offerConsent.visible && !offerAccepted);

  async function handleCreate() {
    const normalizedName = name.trim();
    if (!normalizedName) {
      setNameError(t("organization.nameError"));
      return;
    }
    if (waitingForOffer) return;

    setSaving(true);
    try {
      await onSubmit({
        name: normalizedName,
        address: address.trim(),
        note: note.trim(),
        ...(isOfferAcceptedForOrganization(offerConsent, offerAccepted)
          ? { offerAccepted: true as const }
          : {}),
      });
      Keyboard.dismiss();
      closeSheet();
    } catch (error) {
      // The parent owns API error presentation because the sheet portal is
      // rendered outside the AuthProvider and ToastProvider tree; a refused
      // name is the one shown here, under the field.
      setNameError(getOrganizationNameError(error) ?? undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.keyboardWrap}>
      <KeyboardAwareScrollView
        ScrollViewComponent={KeyboardBottomSheetScrollView}
        style={styles.keyboardScroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 16 },
        ]}
        bottomOffset={72}
        extraKeyboardSpace={16}
        disableScrollOnKeyboardHide={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Ionicons name="business-outline" size={22} color={theme.primary} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>{t("organization.createSheetTitle")}</Text>
            <Text style={styles.description}>
              {t("organization.createSheetDescription")}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("organization.closeLabel")}
            activeOpacity={0.72}
            disabled={saving}
            onPress={closeSheet}
            style={styles.closeButton}
          >
            <Ionicons name="close" size={21} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <AppInput
          variant="sheet"
          label={t("organization.nameLabel")}
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (nameError) setNameError(undefined);
          }}
          placeholder={t("organization.namePlaceholder")}
          iconName="business-outline"
          autoCapitalize="words"
          // autoFocus
          returnKeyType="next"
          error={nameError}
        />
        <AppInput
          variant="sheet"
          label={t("organization.addressLabel")}
          value={address}
          onChangeText={setAddress}
          placeholder={t("organization.addressPlaceholder")}
          iconName="location-outline"
          autoCapitalize="sentences"
          returnKeyType="next"
        />
        <AppInput
          variant="sheet"
          label={t("organization.noteLabel")}
          value={note}
          onChangeText={setNote}
          placeholder={t("organization.notePlaceholder")}
          iconName="chatbubble-ellipses-outline"
          multiline
          numberOfLines={3}
          returnKeyType="default"
          style={styles.noteInput}
        />

        {/* Asked only of someone who has not accepted the offer yet. */}
        {offerConsent.visible ? (
          <OfferConsent
            checked={offerAccepted}
            onChange={setOfferAccepted}
            disabled={saving}
          />
        ) : null}

        <View style={styles.actions}>
          <Text style={styles.requiredHint}>{t("organization.requiredHint")}</Text>
          <PrimaryButton
            label={t("organization.createAction")}
            onPress={() => {
              void handleCreate();
            }}
            loading={saving}
            disabled={saving || waitingForOffer}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("organization.cancel")}
            activeOpacity={0.72}
            disabled={saving}
            onPress={closeSheet}
            style={styles.cancelButton}
          >
            <Text style={styles.cancelText}>{t("organization.cancel")}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    keyboardWrap: { flex: 1 },
    keyboardScroll: { flex: 1 },
    content: {
      paddingHorizontal: ms(14),
      paddingTop: ms(4),
      paddingBottom: ms(25),
      gap: 0,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      marginBottom: ms(9),
    },
    headerIcon: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(15),
      backgroundColor: theme.primaryLight,
    },
    headerCopy: { minWidth: 0, flex: 1, gap: ms(2) },
    title: {
      color: theme.text,
      fontSize: ms(18),
      lineHeight: ms(24),
      fontWeight: "800",
    },
    description: { color: theme.textSecondary, fontSize: ms(12), lineHeight: ms(17) },
    closeButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      backgroundColor: theme.inputBackground,
    },
    noteInput: { minHeight: ms(65), paddingTop: ms(9), textAlignVertical: "top" },
    actions: { gap: ms(7), marginTop: ms(4) },
    requiredHint: { color: theme.textMuted, fontSize: ms(12), lineHeight: ms(16) },
    cancelButton: {
      minHeight: ms(42),
      alignItems: "center",
      justifyContent: "center",
    },
    cancelText: {
      color: theme.textMuted,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
  });
