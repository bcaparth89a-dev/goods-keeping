export function PasswordAccount({ loginId }: { loginId?: string }) {
  if (!loginId) return null;
  return <input type="text" name="username" autoComplete="username" value={loginId} readOnly hidden />;
}
