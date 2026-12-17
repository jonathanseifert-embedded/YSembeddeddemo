"use client";

import { Builder } from "./builder/Builder";
import { Header } from "./Header";

export default function BuilderPage() {
  return <Builder header={<Header active="builder" />} pdfLogoSrc={() => `${window.location.origin}/yardstik-logo-black.png`} />;
}
