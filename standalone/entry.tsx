import { createRoot } from "react-dom/client";
import { Builder } from "../app/builder/Builder";
import logoSvgImport from "../public/yardstik-logo.svg";
import logoPngImport from "../public/yardstik-logo-black.png";

// esbuild inlines these as data-URL strings (Next.js types image imports differently).
const logoSvg = logoSvgImport as unknown as string;
const logoPng = logoPngImport as unknown as string;

function Header() {
  return (
    <header className="header">
      <a href="https://yardstik.com/" target="_blank" rel="noopener noreferrer" aria-label="Yardstik">
        <img src={logoSvg} alt="Yardstik" />
      </a>
      <nav className="nav">
        <span className="on">Integration builder</span>
      </nav>
      <span className="spacer" />
    </header>
  );
}

createRoot(document.getElementById("root")!).render(<Builder header={<Header />} pdfLogoSrc={() => logoPng} />);
