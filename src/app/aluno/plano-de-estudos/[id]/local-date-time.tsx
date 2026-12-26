"use client";

import { useEffect, useState } from "react";

function toLocalInputValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function LocalDateTimeInput({
  value = null,
  required = false,
}: {
  value?: string | null;
  required?: boolean;
}) {
  const [localValue, setLocalValue] = useState("");
  const [timezoneOffset, setTimezoneOffset] = useState("");

  useEffect(() => {
    setLocalValue(toLocalInputValue(value));
    setTimezoneOffset(String(new Date().getTimezoneOffset()));
  }, [value]);

  return (
    <>
      <input
        type="datetime-local"
        name="planned_for"
        required={required}
        value={localValue}
        onChange={(event) => setLocalValue(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal"
      />
      <input type="hidden" name="timezone_offset" value={timezoneOffset} />
    </>
  );
}

export function LocalDateTimeText({ value }: { value: string | null }) {
  const [formatted, setFormatted] = useState("");
  useEffect(() => {
    if (!value) {
      setFormatted("Sem data definida");
      return;
    }
    const date = new Date(value);
    setFormatted(Number.isNaN(date.getTime())
      ? "Sem data definida"
      : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date));
  }, [value]);
  return <>{formatted || " "}</>;
}
