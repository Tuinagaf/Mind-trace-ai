"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Landmark, QrCode, Save, Upload } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/apiClient";
import {
  getMyProBankAccount,
  getMyRefundBankAccount,
  updateMyProBankAccount,
  updateMyRefundBankAccount,
  uploadMyProBankQr,
  uploadMyRefundBankQr,
} from "@/lib/billingApi";

const POPULAR_BANKS = [
  { name: "MB Bank (Quân Đội)", bin: "970422" },
  { name: "Vietcombank (VCB)", bin: "970436" },
  { name: "Techcombank (TCB)", bin: "970407" },
  { name: "BIDV", bin: "970418" },
  { name: "VietinBank", bin: "970415" },
  { name: "ACB", bin: "970416" },
  { name: "VPBank", bin: "970432" },
  { name: "TPBank", bin: "970423" },
  { name: "Sacombank", bin: "970403" },
  { name: "Agribank", bin: "970405" },
];

interface BankAccountSettingsCardProps {
  mode: "user" | "professional";
}

export function BankAccountSettingsCard({ mode }: BankAccountSettingsCardProps) {
  const [bankName, setBankName] = useState("");
  const [bankBin, setBankBin] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data =
        mode === "professional" ? await getMyProBankAccount() : await getMyRefundBankAccount();
      setBankName(data?.bank_name || "");
      setBankBin(data?.bank_bin || "");
      setAccountNumber(data?.bank_account_number || "");
      setAccountHolder(data?.bank_account_holder || "");
      setQrUrl(data?.bank_qr_url || null);
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        bank_name: bankName.trim() || null,
        bank_bin: bankBin.trim() || null,
        bank_account_number: accountNumber.trim() || null,
        bank_account_holder: accountHolder.trim().toUpperCase() || null,
      };
      const updated =
        mode === "professional"
          ? await updateMyProBankAccount(payload)
          : await updateMyRefundBankAccount(payload);
      setBankName(updated.bank_name || "");
      setBankBin(updated.bank_bin || "");
      setAccountNumber(updated.bank_account_number || "");
      setAccountHolder(updated.bank_account_holder || "");
      setQrUrl(updated.bank_qr_url || null);
      setNotice(
        mode === "professional"
          ? "Đã lưu tài khoản nhận giải ngân của chuyên gia (chỉ hiển thị cho Admin đối soát)."
          : "Đã lưu tài khoản nhận hoàn tiền của bạn (được bảo mật riêng tư)."
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể lưu thông tin tài khoản ngân hàng.");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res =
        mode === "professional"
          ? await uploadMyProBankQr(file)
          : await uploadMyRefundBankQr(file);
      if (res?.bank_qr_url) {
        setQrUrl(res.bank_qr_url);
        setNotice("Đã tải lên ảnh mã QR ngân hàng thành công!");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tải lên ảnh mã QR (hỗ trợ JPG/PNG/WEBP ≤ 8MB).");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const inputClass =
    "w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3.5 py-2 text-xs sm:text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary transition-colors";

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Landmark className="w-4 h-4 text-primary shrink-0" />
            <span>
              {mode === "professional"
                ? "Tài khoản ngân hàng & Mã QR nhận tiền giải ngân"
                : "Tài khoản ngân hàng & Mã QR nhận hoàn tiền"}
            </span>
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            {mode === "professional"
              ? "Dùng để Mind Trace chuyển khoản giải ngân sau khi buổi tham vấn hoàn tất. Thông tin này chỉ hiển thị nội bộ cho Quản trị viên tài chính, tuyệt đối không công khai."
              : "Dùng để hệ thống chuyển hoàn tiền nhanh khi lịch hẹn bị hủy hợp lệ hoặc khiếu nại Escrow được hoàn trả."}
          </p>
        </div>
        {accountNumber && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-bold text-primary">
            <CheckCircle2 className="w-3.5 h-3.5" /> Đã cấu hình
          </span>
        )}
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {loading ? (
        <div className="h-24 rounded-xl bg-surface-muted animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <form onSubmit={handleSave} className="md:col-span-2 space-y-3.5">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted block">Chọn nhanh ngân hàng</label>
              <select
                value={bankBin}
                onChange={(e) => {
                  const found = POPULAR_BANKS.find((b) => b.bin === e.target.value);
                  setBankBin(e.target.value);
                  if (found) setBankName(found.name);
                }}
                className={inputClass}
              >
                <option value="">-- Chọn ngân hàng phổ biến hoặc tự nhập --</option>
                {POPULAR_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name} (BIN: {b.bin})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Tên ngân hàng</label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="VD: MB Bank, Vietcombank..."
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted block">Số tài khoản</label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Nhập số tài khoản nhận tiền"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted block">
                Chủ tài khoản (không dấu, in hoa)
              </label>
              <input
                type="text"
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="VD: NGUYEN VAN A"
                className={`${inputClass} uppercase`}
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "Đang lưu..." : "Lưu tài khoản ngân hàng"}</span>
              </button>
            </div>
          </form>

          {/* QR Code Upload Box */}
          <div className="rounded-2xl border border-border bg-surface-muted/40 p-4 flex flex-col items-center text-center space-y-3">
            <p className="text-xs font-bold text-ink flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-primary" />
              <span>Mã QR nhận tiền</span>
            </p>
            {qrUrl ? (
              <div className="w-40 h-40 rounded-xl overflow-hidden border border-border bg-white p-1.5 shadow-sm">
                <img
                  src={qrUrl}
                  alt="Mã QR ngân hàng"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-40 h-40 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center p-3 text-ink-muted">
                <QrCode className="w-8 h-8 opacity-50 mb-1.5" />
                <span className="text-[11px]">Chưa tải ảnh QR</span>
              </div>
            )}
            <label className="min-h-[38px] w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-[var(--primary-foreground)] cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? "Đang tải QR..." : qrUrl ? "Đổi ảnh mã QR" : "Tải ảnh mã QR"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadQr}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      )}
    </Card>
  );
}
