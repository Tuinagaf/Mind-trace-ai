import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, QrCode, Save, Upload } from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { AuthImage } from "@/components/AuthImage";
import { pickMediaFromLibrary } from "@/utils/mediaPicker";

interface Props {
  mode: "user" | "professional";
}

export function BankAccountSettingsCard({ mode }: Props) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const endpoint = mode === "professional" ? "/professionals/me/bank-account" : "/me/bank-account";
  const qrEndpoint = mode === "professional" ? "/professionals/me/bank-qr" : "/me/bank-qr";
  const queryKey = ["bank-account", mode];

  const [bankName, setBankName] = useState("");
  const [bankBin, setBankBin] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const bankQ = useQuery({
    queryKey,
    queryFn: () => api.get<any>(endpoint),
  });

  useEffect(() => {
    const d = bankQ.data;
    if (!d) return;
    setBankName(d.bank_name || "");
    setBankBin(d.bank_bin || "");
    setAccountNumber(d.bank_account_number || "");
    setAccountHolder(d.bank_account_holder || "");
    setQrUrl(d.bank_qr_url || null);
  }, [bankQ.data]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.put<any>(endpoint, {
        bank_name: bankName.trim() || null,
        bank_bin: bankBin.trim() || null,
        bank_account_number: accountNumber.trim() || null,
        bank_account_holder: accountHolder.trim().toUpperCase() || null,
      });
      setBankName(res?.bank_name || "");
      setAccountNumber(res?.bank_account_number || "");
      setAccountHolder(res?.bank_account_holder || "");
      await qc.invalidateQueries({ queryKey });
      showToast({
        title: "Đã lưu tài khoản ngân hàng!",
        body:
          mode === "professional"
            ? "Thông tin nhận giải ngân chỉ hiển thị cho Admin đối soát."
            : "Tài khoản nhận hoàn tiền của bạn đã được cập nhật.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Lỗi lưu tài khoản", e?.message || "Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const handlePickQr = async () => {
    if (uploading) return;
    const picked = await pickMediaFromLibrary();
    if (!picked) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", {
        uri: picked.uri,
        name: picked.name || "bank_qr.jpg",
        type: picked.type || "image/jpeg",
      } as any);
      const res = await api.postForm<any>(qrEndpoint, fd);
      if (res?.bank_qr_url) {
        setQrUrl(res.bank_qr_url);
        await qc.invalidateQueries({ queryKey });
        showToast({ title: "Đã tải ảnh mã QR ngân hàng!", variant: "success" });
      }
    } catch (e: any) {
      Alert.alert("Không thể tải ảnh QR", e?.message || "Vui lòng chọn ảnh JPG/PNG ≤ 8MB.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <Building2 size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
          {mode === "professional"
            ? "Tài khoản & Mã QR nhận giải ngân"
            : "Tài khoản & Mã QR nhận hoàn tiền"}
        </Text>
        {accountNumber ? <CheckCircle2 size={16} color={colors.primary} /> : null}
      </View>

      <Text style={[styles.sub, { color: colors.inkMuted }]}>
        {mode === "professional"
          ? "Dùng để hệ thống chuyển tiền sau khi hoàn tất phiên tham vấn (chỉ Admin thấy, ẩn công khai)."
          : "Dùng để nhận tiền hoàn trả khi hủy lịch hợp lệ hoặc giải quyết khiếu nại Escrow."}
      </Text>

      <View style={styles.field}>
        <Text style={[styles.lbl, { color: colors.inkMuted }]}>Tên ngân hàng</Text>
        <TextInput
          value={bankName}
          onChangeText={setBankName}
          placeholder="VD: MB Bank, Vietcombank, Techcombank..."
          placeholderTextColor={colors.inkMuted}
          style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
        />
      </View>

      <View style={styles.field}>
        <Text style={[styles.lbl, { color: colors.inkMuted }]}>Số tài khoản nhận tiền</Text>
        <TextInput
          value={accountNumber}
          onChangeText={setAccountNumber}
          placeholder="Nhập số tài khoản"
          placeholderTextColor={colors.inkMuted}
          keyboardType="number-pad"
          style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
        />
      </View>

      <View style={styles.field}>
        <Text style={[styles.lbl, { color: colors.inkMuted }]}>Chủ tài khoản (in hoa, không dấu)</Text>
        <TextInput
          value={accountHolder}
          onChangeText={setAccountHolder}
          placeholder="VD: NGUYEN VAN A"
          placeholderTextColor={colors.inkMuted}
          autoCapitalize="characters"
          style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
        />
      </View>

      <View style={[styles.qrRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
        {qrUrl ? (
          <AuthImage uri={qrUrl} style={styles.qrPreview} resizeMode="contain" />
        ) : (
          <View style={[styles.qrPlaceholder, { borderColor: colors.border }]}>
            <QrCode size={24} color={colors.inkMuted} />
          </View>
        )}
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink }}>
            Ảnh mã QR ngân hàng
          </Text>
          <BouncyPressable
            disabled={uploading}
            onPress={() => void handlePickQr()}
            style={[styles.qrBtn, { borderColor: colors.primary, backgroundColor: colors.card }]}
          >
            {uploading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <>
                <Upload size={14} color={colors.primary} />
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                  {qrUrl ? "Đổi ảnh mã QR" : "Tải ảnh mã QR"}
                </Text>
              </>
            )}
          </BouncyPressable>
        </View>
      </View>

      <BouncyPressable
        disabled={saving}
        onPress={() => void handleSave()}
        style={[styles.saveBtn, { backgroundColor: colors.primary }]}
      >
        {saving ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Save size={15} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>
              Lưu thông tin ngân hàng
            </Text>
          </>
        )}
      </BouncyPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 10 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 14.5, fontWeight: "900" },
  sub: { fontSize: 12, lineHeight: 17 },
  field: { gap: 4 },
  lbl: { fontSize: 11.5, fontWeight: "700" },
  input: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5 },
  qrRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
  },
  qrPreview: { width: 64, height: 64, borderRadius: 10, backgroundColor: "#FFFFFF" },
  qrPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  qrBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    paddingVertical: 12,
    marginTop: 2,
  },
});
