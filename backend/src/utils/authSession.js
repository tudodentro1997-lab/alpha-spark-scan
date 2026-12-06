export function firebaseSessionIsCurrent(user, claims) {
  if (!user.sessionRevokedAt) return true;
  const revokedAt = new Date(user.sessionRevokedAt).getTime();
  return Number.isFinite(revokedAt) && Number.isFinite(claims?.auth_time)
    && claims.auth_time > Math.floor(revokedAt / 1000);
}
