"use client";

import React, { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let activeQueryClient: QueryClient | null = null;

/** Xóa sạch toàn bộ React Query cache khi đổi tài khoản / đăng xuất để chống rò rỉ dữ liệu chéo giữa các tài khoản chuyên gia/người dùng. */
export function clearAppQueryCache(): void {
  if (activeQueryClient) {
    activeQueryClient.clear();
  }
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: false,
          },
        },
      })
  );

  useEffect(() => {
    activeQueryClient = queryClient;
    return () => {
      if (activeQueryClient === queryClient) {
        activeQueryClient = null;
      }
    };
  }, [queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
