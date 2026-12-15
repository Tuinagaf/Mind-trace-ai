import React, { useEffect, useState } from "react";
import { Image, ImageProps, ImageStyle, StyleProp, View } from "react-native";
import { getAccessToken, resolveMediaUrl } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";

let cachedToken: string | null = null;

export function AuthImage({
  uri,
  style,
  resizeMode = "cover",
  hideOnError = false,
  ...rest
}: Omit<ImageProps, "source"> & {
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  hideOnError?: boolean;
}) {
  const { colors } = useTheme();
  const [token, setToken] = useState<string | null>(cachedToken);
  const [failed, setFailed] = useState(false);
  const resolved = resolveMediaUrl(uri);

  useEffect(() => {
    let active = true;
    void getAccessToken().then((tk) => {
      cachedToken = tk;
      if (active) setToken(tk);
    });
    return () => {
      active = false;
    };
  }, [uri]);

  if (!resolved || failed) {
    if (hideOnError) return null;
    return (
      <View
        style={[
          style as any,
          { backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
        ]}
      />
    );
  }

  const isExternal =
    resolved.startsWith("https://img.youtube.com/") ||
    resolved.startsWith("https://res.cloudinary.com/");

  return (
    <Image
      {...rest}
      resizeMode={resizeMode}
      style={style}
      onError={() => setFailed(true)}
      source={{
        uri: resolved,
        headers: !isExternal && token ? { Authorization: `Bearer ${token}` } : undefined,
      }}
    />
  );
}
