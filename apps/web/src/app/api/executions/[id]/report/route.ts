import { NextResponse } from 'next/server';
import { renderHtmlReport } from '@tracezero/reporting';
import { requireUser } from '@/server/auth';
import { ApiError, handleRouteError } from '@/server/http';
import { loadExecutionReport } from '@/server/reports';
import { idParamSchema } from '@/server/schemas';

interface Params {
  params: Promise<{ id: string }>;
}

/** Download the structured JSON report or the printable HTML report. */
export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const id = idParamSchema.parse((await params).id);
    const format = new URL(request.url).searchParams.get('format') ?? 'json';
    if (format !== 'json' && format !== 'html') {
      throw new ApiError(422, 'INVALID_FORMAT', 'The report format must be "json" or "html".');
    }
    const download = new URL(request.url).searchParams.get('download') === '1';
    const report = await loadExecutionReport(user.id, id);

    if (format === 'html') {
      const html = renderHtmlReport(report);
      return new NextResponse(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="tracezero-${id}.html"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        },
      });
    }

    return new NextResponse(JSON.stringify(report, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="tracezero-${id}.json"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/executions/:id/report');
  }
}
