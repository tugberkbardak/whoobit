import { NextResponse, type NextRequest } from 'next/server';
import { HOST } from '@/lib/host';

// The Host check blocks DNS rebinding, so another website cannot read this app through the browser.
// The Origin check stops another website from posting to it, for example to start a sync.
export function proxy(request: NextRequest) {
  const origin = request.headers.get('origin');
  const write = request.method !== 'GET' && request.method !== 'HEAD';
  if (request.headers.get('host') !== HOST || (write && origin !== `http://${HOST}`)) return new NextResponse('Forbidden', { status: 403 });
  return NextResponse.next();
}
