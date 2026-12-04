export function isPatientVisibleDoctor(doctor: unknown): boolean {
  if (!doctor || typeof doctor !== 'object') return false;

  const item = doctor as Record<string, unknown>;
  if (item.is_verified !== undefined && item.is_verified !== true) return false;
  if (item.verification_rejected === true) return false;
  if (item.verificationStatus !== undefined && item.verificationStatus !== 'verified') return false;

  return true;
}

export function filterVisibleDoctors<T>(doctors: T[] | null | undefined): T[] {
  if (!Array.isArray(doctors)) return [];
  return doctors.filter(isPatientVisibleDoctor);
}
