"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  Mail,
  CheckCircle,
  Save,
  HeartHandshake,
  KeyRound,
  Calendar,
  Image as ImageIcon,
  Upload,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Alert } from "@/components/ui/Alert";
import { ProfileSessionsSection } from "@/components/profile/ProfileSessionsSection";
import { ProfileCommunityActivitySection } from "@/components/profile/ProfileCommunityActivitySection";
import { ProfilePrivacySettingsSection } from "@/components/profile/ProfilePrivacySettingsSection";
import { BankAccountSettingsCard } from "@/components/profile/BankAccountSettingsCard";
import { ApiError } from "@/lib/apiClient";
import { uploadMyAvatar } from "@/lib/accountActivityApi";
import {
  changePassword,
  patchMyProfile,
  type AllowedGender,
  type ProfilePatchPayload,
} from "@/lib/profileApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function ProfilePage() {
  const router = useRouter();
  const { user, canApplyAsExpert, updateUserProfile, logout } = useAuth();
  const p = COPY_VI.profile;

  const [fullName, setFullName] = useState(user?.fullName || COPY_VI.nav.guest);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || "");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<"" | AllowedGender>("");
  const [bio, setBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.fullName) setFullName(user.fullName);
    if (user?.avatarUrl !== undefined) setAvatarUrl(user.avatarUrl || "");
  }, [user?.fullName, user?.avatarUrl]);

  const email = user?.email || "";

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || uploadingAvatar) return;
    setUploadingAvatar(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      const res = await uploadMyAvatar(file);
      if (res?.avatar_url) {
        setAvatarUrl(res.avatar_url);
        if (typeof updateUserProfile === "function") {
          updateUserProfile({ avatarUrl: res.avatar_url });
        }
        setProfileSuccess("Đã tải lên ảnh đại diện thành công!");
      }
    } catch (err) {
      setProfileError(
        err instanceof ApiError
          ? err.message
          : "Không thể tải lên ảnh đại diện (chỉ hỗ trợ JPG/PNG/WEBP tối đa 2MB)."
      );
    } finally {
      setUploadingAvatar(false);
      e.target.value = "";
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileError(null);
    setProfileSuccess(null);

    const payload: ProfilePatchPayload = {
      full_name: fullName.trim(),
    };
    if (avatarUrl.trim() !== (user?.avatarUrl || "")) {
      payload.avatar_url = avatarUrl.trim();
    }
    if (birthDate.trim()) {
      payload.birth_date = birthDate.trim();
    }
    if (gender) {
      payload.gender = gender;
    }
    if (bio.trim()) {
      payload.bio = bio.trim();
    }

    try {
      const updated = await patchMyProfile(payload);
      if (updated?.full_name) {
        setFullName(updated.full_name);
      }
      if (typeof updateUserProfile === "function") {
        updateUserProfile({
          fullName: updated?.full_name || fullName.trim(),
          avatarUrl: updated?.avatar_url ?? null,
        });
      }
      setProfileSuccess(p.saveSuccess);
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : p.saveError);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingPassword) return;
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword !== confirmPassword) {
      setPasswordError(p.passwordMismatchError);
      return;
    }

    setChangingPassword(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(res?.message || p.changePasswordSuccess);
      setTimeout(() => {
        void logout().finally(() => {
          router.push("/login");
        });
      }, 1500);
    } catch (err) {
      setPasswordError(
        err instanceof ApiError ? err.message : p.changePasswordError
      );
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-extrabold text-ink">{p.pageTitle}</h1>
        <p className="text-xs text-ink-muted mt-1">{p.pageSubtitle}</p>
      </div>

      {/* Personal Profile Card */}
      <div className="astra-card p-4 sm:p-6 md:p-8 space-y-6">
        <div className="flex items-center gap-3.5 sm:gap-4 pb-6 border-b border-border">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-surface-muted border-2 border-primary flex items-center justify-center text-xl font-bold text-primary shrink-0">
            {avatarUrl || user?.avatarUrl ? (
              <img
                src={avatarUrl || user?.avatarUrl}
                alt={fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              fullName.charAt(0)
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-ink break-words">{fullName}</h2>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-primary/20 text-primary border border-primary/40">
                Vai trò: {user?.role || "USER"}
              </span>
              <span className="text-[11px] text-primary flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" /> Đã xác thực
              </span>
              <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-semibold bg-surface-muted text-primary border border-primary/40 hover:bg-primary hover:text-white cursor-pointer transition-colors motion-reduce:transition-none">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? "Đang tải ảnh..." : "Tải ảnh đại diện"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadAvatar}
                  disabled={uploadingAvatar}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          {profileError && <Alert variant="warning">{profileError}</Alert>}
          {profileSuccess && <Alert variant="info">{profileSuccess}</Alert>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-full-name"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.fullNameLabel}:
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-full-name"
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.emailLabel}:
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-email"
                  type="email"
                  value={email}
                  disabled
                  className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink-muted cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-birth-date"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.birthDateLabel}:
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="profile-birth-date"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-gender"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.genderLabel}:
              </label>
              <select
                id="profile-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as "" | AllowedGender)}
                className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              >
                <option value="">{p.genderUnset}</option>
                <option value="male">{p.genderMale}</option>
                <option value="female">{p.genderFemale}</option>
                <option value="non_binary">{p.genderNonBinary}</option>
                <option value="other">{p.genderOther}</option>
                <option value="prefer_not_say">{p.genderPreferNotSay}</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-avatar-url"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {p.avatarUrlLabel}:
            </label>
            <div className="relative">
              <ImageIcon className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="profile-avatar-url"
                type="text"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder={p.avatarUrlPlaceholder}
                className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {p.bioLabel}:
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={p.bioPlaceholder}
              className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[44px] gradient-btn-primary px-6 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 disabled:opacity-60 transition-opacity motion-reduce:transition-none"
            >
              <Save className="w-4 h-4" />
              <span>{savingProfile ? p.savingButton : p.saveButton}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Change Password Card */}
      <div className="astra-card p-6 md:p-8 space-y-5">
        <div className="space-y-1 border-b border-border pb-4">
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-primary" />
            <span>{p.changePasswordTitle}</span>
          </h2>
          <p className="text-xs text-ink-muted">{p.changePasswordSubtitle}</p>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4">
          {passwordError && <Alert variant="warning">{passwordError}</Alert>}
          {passwordSuccess && <Alert variant="info">{passwordSuccess}</Alert>}

          <div>
            <label
              htmlFor="current-password"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {p.currentPasswordLabel}:
            </label>
            <input
              id="current-password"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="new-password"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.newPasswordLabel}:
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="text-xs text-ink-muted font-semibold block mb-1"
              >
                {p.confirmPasswordLabel}:
              </label>
              <input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <p className="text-[11px] text-ink-muted">{p.passwordHint}</p>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={changingPassword}
              className="min-h-[44px] px-6 py-2.5 rounded-xl text-xs font-semibold bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white disabled:opacity-60 flex items-center gap-2 transition-colors motion-reduce:transition-none"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {changingPassword
                  ? p.changingPasswordButton
                  : p.changePasswordButton}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* User Refund Bank Account & QR Settings */}
      <BankAccountSettingsCard mode="user" />

      {/* Profile Privacy & Per-Friend Visibility Controls */}
      <ProfilePrivacySettingsSection />

      {/* Active Sessions & Devices Card */}
      <ProfileSessionsSection />

      {/* Personal Community Activity Card */}
      <ProfileCommunityActivitySection />

      {canApplyAsExpert && (
        <div className="astra-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-border bg-surface">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-primary" />
              <span>{p.applyExpertTitle}</span>
            </h2>
            <p className="text-xs text-ink-muted">{p.applyExpertDesc}</p>
          </div>
          <Link
            href="/professional"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white transition-colors motion-reduce:transition-none shrink-0"
          >
            {p.applyExpertBtn}
          </Link>
        </div>
      )}
    </div>
  );
}
