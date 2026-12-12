import { Alert, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

export interface PickedUploadFile {
  uri: string;
  name: string;
  type: string;
  isVideo: boolean;
}

function normalizePickedAsset(asset: ImagePicker.ImagePickerAsset, idx = 0): PickedUploadFile {
  const isVideo = asset.type === "video";
  const rawMime = (asset.mimeType || "").toLowerCase();
  const rawUriLower = (asset.uri || "").toLowerCase();
  const rawNameLower = (asset.fileName || "").toLowerCase();

  const isHeic =
    !isVideo &&
    (rawMime.includes("heic") ||
      rawMime.includes("heif") ||
      rawUriLower.endsWith(".heic") ||
      rawUriLower.endsWith(".heif") ||
      rawNameLower.endsWith(".heic") ||
      rawNameLower.endsWith(".heif"));

  const isMov =
    isVideo &&
    (rawMime.includes("quicktime") ||
      rawUriLower.endsWith(".mov") ||
      rawNameLower.endsWith(".mov"));

  const ext = isVideo
    ? rawMime.includes("webm")
      ? "webm"
      : isMov
      ? "mov"
      : "mp4"
    : isHeic
    ? "heic"
    : rawMime.includes("png") || rawUriLower.endsWith(".png")
    ? "png"
    : rawMime.includes("webp") || rawUriLower.endsWith(".webp")
    ? "webp"
    : rawMime.includes("gif") || rawUriLower.endsWith(".gif")
    ? "gif"
    : "jpg";

  const mime = isVideo
    ? rawMime.startsWith("video/")
      ? rawMime
      : isMov
      ? "video/quicktime"
      : "video/mp4"
    : isHeic
    ? "image/heic"
    : ext === "png"
    ? "image/png"
    : ext === "webp"
    ? "image/webp"
    : ext === "gif"
    ? "image/gif"
    : "image/jpeg";

  // Keep clean ASCII filename without spaces so iOS multipart never breaks
  const safeName = `${isVideo ? "video" : "photo"}_${Date.now()}_${idx}.${ext}`;

  return {
    uri: asset.uri,
    name: safeName,
    type: mime,
    isVideo,
  };
}

async function ensureLibraryPermission(): Promise<boolean> {
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted || current.accessPrivileges === "limited") return true;
  const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!req.granted && req.accessPrivileges !== "limited") {
    Alert.alert(
      "Cần quyền truy cập Ảnh & Video",
      "Vui lòng cấp quyền truy cập Thư viện Ảnh cho Expo Go / Mind Trace AI trong Cài đặt iPhone."
    );
    return false;
  }
  return true;
}

export async function pickImagesFromLibrary(options?: {
  multiple?: boolean;
  selectionLimit?: number;
  allowsEditing?: boolean;
  aspect?: [number, number];
}): Promise<PickedUploadFile[]> {
  try {
    const ok = await ensureLibraryPermission();
    if (!ok) return [];

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: Boolean(options?.multiple),
      selectionLimit: options?.multiple ? options?.selectionLimit ?? 4 : 1,
      allowsEditing: options?.multiple ? false : Boolean(options?.allowsEditing),
      aspect: options?.aspect,
      quality: 0.65,
      ...(Platform.OS === "ios"
        ? {
            preferredAssetRepresentationMode:
              ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
          }
        : {}),
    });

    if (res.canceled || !res.assets?.length) return [];
    return res.assets.map((a, idx) => normalizePickedAsset(a, idx));
  } catch (err: any) {
    Alert.alert("Không mở được Thư viện Ảnh", err?.message || "Vui lòng thử lại.");
    return [];
  }
}

export async function pickMediaFromLibrary(): Promise<PickedUploadFile | null> {
  try {
    const ok = await ensureLibraryPermission();
    if (!ok) return null;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: false,
      quality: 0.65,
      videoMaxDuration: 60,
      ...(Platform.OS === "ios"
        ? {
            preferredAssetRepresentationMode:
              ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
            videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality,
          }
        : {}),
    });

    if (res.canceled || !res.assets?.[0]) return null;
    return normalizePickedAsset(res.assets[0], 0);
  } catch (err: any) {
    Alert.alert("Không mở được Ảnh / Video", err?.message || "Vui lòng thử lại.");
    return null;
  }
}
