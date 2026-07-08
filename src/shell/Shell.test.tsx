import { render, screen, within } from "@testing-library/react";
import { SHORELINE, type Route } from "../routing/route.ts";
import { Shell } from "./Shell.tsx";

const repos = [
  { owner: "jamesagarside", repo: "beachfront" },
  { owner: "acme", repo: "widgets" },
];

describe("Shell", () => {
  it("renders the wordmark, the Shoreline link, and a nav item per repo", () => {
    render(
      <Shell route={SHORELINE} repos={repos}>
        <p>content</p>
      </Shell>,
    );

    expect(
      screen.getByRole("heading", { name: /beachfront/i }),
    ).toBeInTheDocument();

    const shoreline = screen.getByRole("link", { name: /shoreline/i });
    expect(shoreline).toHaveAttribute("href", "#/");

    expect(screen.getByRole("link", { name: /beachfront/i })).toHaveAttribute(
      "href",
      "#/repo/jamesagarside/beachfront",
    );
    expect(screen.getByRole("link", { name: /widgets/i })).toHaveAttribute(
      "href",
      "#/repo/acme/widgets",
    );
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("renders the wordmark in the display face, leaving UI text on the sans stack", () => {
    render(
      <Shell route={SHORELINE} repos={repos}>
        <p />
      </Shell>,
    );
    // Outfit is reserved for the wordmark; the rest of the UI stays on Inter.
    expect(screen.getByRole("heading", { name: /beachfront/i })).toHaveClass(
      "font-display",
    );
  });

  it("marks the Shoreline active on the home route", () => {
    render(
      <Shell route={SHORELINE} repos={repos}>
        <p />
      </Shell>,
    );
    expect(screen.getByRole("link", { name: /shoreline/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // No repo is current on the home route.
    expect(screen.getByRole("link", { name: /widgets/i })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks the open repo active on a per-repo route", () => {
    const route: Route = { kind: "repo", owner: "acme", repo: "widgets" };
    render(
      <Shell route={route} repos={repos}>
        <p />
      </Shell>,
    );
    expect(screen.getByRole("link", { name: /widgets/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("link", { name: /shoreline/i }),
    ).not.toHaveAttribute("aria-current");
  });

  it("handles an empty Registry calmly", () => {
    render(
      <Shell route={SHORELINE} repos={[]}>
        <p />
      </Shell>,
    );
    const nav = screen.getByRole("navigation", { name: /beachfront views/i });
    expect(within(nav).getByText(/none linked yet/i)).toBeInTheDocument();
  });

  it("shows the demo indicator and the auth aside only when asked", () => {
    const { rerender } = render(
      <Shell route={SHORELINE} repos={repos}>
        <p />
      </Shell>,
    );
    expect(screen.queryByText(/demo data/i)).not.toBeInTheDocument();

    rerender(
      <Shell
        route={SHORELINE}
        repos={repos}
        demo
        aside={<span>sign-in here</span>}
      >
        <p />
      </Shell>,
    );
    expect(screen.getByText(/demo data/i)).toBeInTheDocument();
    expect(screen.getByText(/sign-in here/i)).toBeInTheDocument();
  });
});
