import { adminRoutes } from '@/server/api/admin';
import { assistantRoutes } from '@/server/api/assistant';
import { authRoutes } from '@/server/api/auth';
import { handle } from '@/server/api/kit';
import { listingRoutes } from '@/server/api/listings';
import { phase1Routes } from '@/server/api/phase1';
import { phase2Routes } from '@/server/api/phase2';
import { phase3Routes } from '@/server/api/phase3';
import { phase4Routes } from '@/server/api/phase4';
import { phase5Routes } from '@/server/api/phase5';
import { socialRoutes } from '@/server/api/social';

export const maxDuration = 60;
const routes = { ...authRoutes, ...listingRoutes, ...socialRoutes, ...adminRoutes, ...assistantRoutes, ...phase1Routes, ...phase2Routes, ...phase3Routes, ...phase4Routes, ...phase5Routes };
const run = async (req: Request, { params }: { params: Promise<{ path: string[] }> }) => handle(routes, req, (await params).path.map(encodeURIComponent));
export { run as GET, run as POST, run as PUT, run as PATCH, run as DELETE };
