import Link from "next/link";

export function Header({ active, right }: { active: "builder" | "advisor"; right?: React.ReactNode }) {
  return (
    <header className="header">
      <a href="https://yardstik.com/" target="_blank" rel="noopener noreferrer" aria-label="Yardstik">
        <img src="/yardstik-logo.svg" alt="Yardstik" />
      </a>
      <nav className="nav">
        <Link href="/" className={active === "builder" ? "on" : ""}>
          Integration builder
        </Link>
        <Link href="/advisor" className={active === "advisor" ? "on" : ""}>
          Ask the advisor
        </Link>
      </nav>
      <span className="spacer" />
      {right}
    </header>
  );
}
