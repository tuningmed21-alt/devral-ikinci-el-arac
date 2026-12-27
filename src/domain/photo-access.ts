import { effectiveListingStatus, type ListingStatus } from './types';

export type PhotoViewer = { id: string; role: 'user' | 'moderator' | 'admin' } | null;

/** Süresi dolmuş canlı ilan fotoğraflarını herkese açık olmaktan çıkarır. */
export function photoAccessDecision(status: ListingStatus, expiresAt: string | Date | null | undefined, dealerOk: boolean, ownerId: string, viewer: PhotoViewer, now = Date.now()) {
  const effectiveStatus = effectiveListingStatus(status, expiresAt, now);
  const isPublic = (effectiveStatus === 'yayinda' || effectiveStatus === 'satildi') && dealerOk;
  const allowed = isPublic || !!viewer && (viewer.id === ownerId || viewer.role === 'admin' || viewer.role === 'moderator');
  return { allowed, isPublic, effectiveStatus };
}
