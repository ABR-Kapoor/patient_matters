const ADMIN_EMAILS = (process.env.ADMIN_PUSH_EMAILS || process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
    const normalized = String(email || '').trim().toLowerCase();
    return Boolean(normalized && ADMIN_EMAILS.includes(normalized));
}
