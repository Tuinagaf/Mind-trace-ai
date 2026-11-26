// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import KnowledgeListPage from "../page";
import KnowledgeDetailPage from "../[slug]/page";
import { COPY_VI } from "../../../../../shared/copy/vi";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("Knowledge Base pages", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders EmptyState when knowledge list is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      })
    );

    render(<KnowledgeListPage />);

    await waitFor(() => {
      expect(screen.getByText(COPY_VI.knowledge.emptyTitle)).toBeTruthy();
    });
  });

  it("renders not-found Alert when article slug is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ success: false, error: { code: "RESOURCE_NOT_FOUND" } }),
      })
    );

    render(<KnowledgeDetailPage params={{ slug: "chua-co" }} />);

    await waitFor(() => {
      expect(screen.getByText(COPY_VI.knowledge.notFound)).toBeTruthy();
    });
  });
});
