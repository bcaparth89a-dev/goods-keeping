"use client";

import { useState } from "react";

export function useFormValidation<T extends string>() {
  const [touched, setTouched] = useState<Partial<Record<T, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);

  return {
    blur: (field: T) => setTouched(previous => ({ ...previous, [field]: true })),
    show: (field: T) => submitted || Boolean(touched[field]),
    submit: () => setSubmitted(true),
    reset: () => {
      setTouched({});
      setSubmitted(false);
    },
  };
}
