import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

const isAdminRoute = createRouteMatcher(['/admin(.*)', '/api/admin(.*)']);

export default clerkMiddleware(async (auth, req) => {
  try {
    const session = await auth();

    if (isAdminRoute(req) && !session.userId) {
      if (req.nextUrl.pathname.startsWith('/api/')) {
        return NextResponse.json(
          { success: false, error: 'UNAUTHENTICATED', message: 'Sign in with an admin account to continue.' },
          { status: 401 },
        );
      }
      return NextResponse.redirect(new URL('/unauthorized', req.url));
    }

  } catch (error) {
    console.error('Clerk middleware error:', error);
    return NextResponse.next();
  }
});

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
