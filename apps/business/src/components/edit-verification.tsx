"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api-client";
import { HelpIcon } from "@/components/help-icon";
import { useLanguage } from "@/components/language-selector";
import type { Message } from "@/lib/i18n";

export function useEditVerification() {
  const { t } = useLanguage();
  const modal = useRef<HTMLDialogElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const next = useRef<(() => void) | null>(null);
  const checking = useRef(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const [statusError, setStatusError] = useState(false);

  const verify = useCallback(async (action: () => void) => {
    if (checking.current || modal.current?.open) return;
    checking.current = true;
    setStatusError(false);
    try {
      const result = await apiRequest<{ verified: boolean }>("/edit-entries/verification", { cache: "no-store" });
      if (result.data?.verified) action();
      else {
        next.current = action;
        setVisible(false);
        setError(null);
        modal.current?.showModal();
        password.current?.focus();
      }
    } catch {
      setStatusError(true);
    } finally {
      checking.current = false;
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking.current || !password.current?.value) return;
    checking.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{ verified: boolean }>("/edit-entries/verification", {
        method: "POST", body: JSON.stringify({ password: password.current.value }),
      });
      if (!result.data?.verified) throw Error("Verification not confirmed");
      modal.current?.close();
      const action = next.current;
      next.current = null;
      action?.();
    } catch (err) {
      const code = err instanceof ApiError ? err.statusCode : 0;
      setError(code === 429 ? "editPasswordLimit" : code === 403 ? "editPasswordInvalid" : code === 401 ? "masterSignIn" : "masterFailure");
    } finally {
      if (password.current) password.current.value = "";
      setVisible(false);
      checking.current = false;
      setBusy(false);
    }
  }

  const prompt = <>
    {statusError && <p role="alert" className="text-sm text-red-700">{t("masterFailure")}</p>}
    <dialog ref={modal} aria-labelledby="edit-verify-heading" onCancel={event => { if (checking.current) event.preventDefault(); }}
      onClose={() => { if (password.current) password.current.value = ""; setVisible(false); }}
      className="fixed inset-0 m-auto w-[min(27rem,calc(100vw-2rem))] rounded-xl border border-blue-100 bg-white p-5 text-[#123D63] shadow-xl backdrop:bg-slate-900/45">
      <form onSubmit={submit} className="space-y-3">
        <h2 id="edit-verify-heading" className="flex items-center gap-2 text-base font-semibold"><LockKeyhole className="size-4" aria-hidden />{t("editVerifyPrompt")} <HelpIcon topic="editVerify"/></h2>
        <label className="block text-sm font-medium" htmlFor="edit-verify-password">{t("editPassword")}</label>
        <div className="flex gap-2">
          <input id="edit-verify-password" ref={password} type={visible ? "text" : "password"} autoComplete="current-password"
            className="entry-control" required maxLength={1024} disabled={busy} />
          <button type="button" className="entry-button" aria-label={t(visible ? "editHidePassword" : "editShowPassword")}
            onClick={() => setVisible(value => !value)}>{visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}</button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="entry-button" disabled={busy} onClick={() => modal.current?.close()}>{t("cancel")}</button>
          <button type="submit" className="entry-button entry-button-primary" disabled={busy}>{t(busy ? "editVerifying" : "editVerify")}</button>
        </div>
      </form>
    </dialog>
  </>;
  return { verify, prompt };
}

