"use client";

import { useEffect } from "react";

export function ClearActionQuery() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("resultado")) return;

    url.searchParams.delete("resultado");
    url.searchParams.delete("codigo");
    url.searchParams.delete("concurso");
    url.searchParams.delete("cargo");

    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  return null;
}
