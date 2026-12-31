"use client";

import { useState } from "react";

function toLocalInputValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function offsetForLocalValue(value: string) {
  if (!value || !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$/.test(value)) return "";
  const selectedDate = new Date(value);
  return Number.isNaN(selectedDate.getTime()) ? "" : String(selectedDate.getTimezoneOffset());
}

export function LocalDateTimeInput({
  value = null,
  required = false,
}: {
  value?: string | null;
  required?: boolean;
}) {
  return <LocalDateTimeInputState key={value ?? "__null__"} value={value} required={required} />;
}

function LocalDateTimeInputState({ value, required }: { value: string | null; required: boolean }) {
  const [localValue, setLocalValue] = useState(() => toLocalInputValue(value));
  const [timezoneOffset, setTimezoneOffset] = useState(() => offsetForLocalValue(toLocalInputValue(value)));

  function updateLocalValue(nextValue: string) {
    setLocalValue(nextValue);
    setTimezoneOffset(offsetForLocalValue(nextValue));
  }

  return (
    <>
      <input
        type="datetime-local"
        name="planned_for"
        required={required}
        value={localValue}
        onChange={(event) => updateLocalValue(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal"
      />
      <input type="hidden" name="timezone_offset" value={timezoneOffset} />
    </>
  );
}

export function LocalDateTimeText({ value }: { value: string | null }) {
  if (!value) return <>Sem data definida</>;
  const date = new Date(value);
  return <>{Number.isNaN(date.getTime())
    ? "Sem data definida"
    : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date)}</>;
}
