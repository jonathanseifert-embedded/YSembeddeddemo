import { createRoot } from "react-dom/client";
import { Builder } from "../app/builder/Builder";
import logoSvg from "../public/yardstik-logo.svg";
import logoPng from "../public/yardstik-logo-black.png";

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
