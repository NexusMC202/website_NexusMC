import { authenticatedUser } from './auth';

/** Only a live website session admits private launcher downloads; never client flags. */
export async function launcherDownloadAccess(request: Request) {
  try {
    const user = await authenticatedUser(request);
    return user ? { allowed: true as const, status: 200 as const }
      : { allowed: false as const, status: 401 as const };
  } catch {
    return { allowed: false as const, status: 503 as const };
  }
}
