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
  const extFromMime = isVideo
    ? rawMime.includes("webm")
      ? "webm"
      : "mp4"
    : rawMime.includes("png")
    ? "png"
    : rawMime.includes("webp")
    ? "webp"
    : "jpg";

  const mime = isVideo
    ? rawMime.startsWith("video/")
      ? rawMime
      : "video/mp4"
    : rawMime === "image/png" || rawMime === "image/webp" || rawMime === "image/jpeg"
    ? rawMime
    : "image/jpeg";

  const safeName =
    asset.fileName && !asset.fileName.toLowerCase().endsWith(".heic")
      ? asset.fileName
      : `${isVideo ? "video" : "photo"}_${Date.now()}_${idx}.${extFromMime}`;

  return {
    uri: asset.uri,
    name: safeName,
    type: mime,
    isVideo,
  };
}

async function ensureLibraryPermission(): Promise<boolean> {
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;
  const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!req.granted) {
    Alert.alert(
      "Cần quyền truy cập Ảnh",
      "Vui lòng cấp quyền truy cập Thư viện Ảnh cho Expo Go / Mind Trace AI trong Cài đặt điện thoại."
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
  const ok = await ensureLibraryPermission();
  if (!ok) return [];

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: Boolean(options?.multiple),
    selectionLimit: options?.multiple ? options?.selectionLimit ?? 4 : 1,
    allowsEditing: options?.multiple ? false : Boolean(options?.allowsEditing),
    aspect: options?.aspect,
    quality: 0.78,
    // Forces iOS to transcode HEIC -> standard JPEG automatically!
    ...(Platform.OS === "ios"
      ? {
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        }
      : {}),
  });

  if (res.canceled || !res.assets?.length) return [];
  return res.assets.map((a, idx) => normalizePickedAsset(a, idx));
}

export async function pickMediaFromLibrary(): Promise<PickedUploadFile | null> {
  const ok = await ensureLibraryPermission();
  if (!ok) return null;

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: false,
    quality: 0.78,
    ...(Platform.OS === "ios"
      ? {
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        }
      : {}),
  });

  if (res.canceled || !res.assets?.[0]) return null;
  return normalizePickedAsset(res.assets[0], 0);
}
