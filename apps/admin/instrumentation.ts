import type { Instrumentation } from 'next';

// Stage 4f: capture unhandled server errors in the shared ErrorLog table.
//
// The database write is fired without awaiting, so a slow or down database
// cannot add latency to the request that is already failing. The helper
// catches everything internally; the extra `.catch` is belt-and-braces for a
// rejected dynamic import. Edge-runtime errors are skipped because Prisma is
// Node-only; the Node server handles the same routes in this deployment.
export const onRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context
) => {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return;
  }

  void import('@colina/db/error-log')
    .then(({ captureRequestError }) =>
      captureRequestError({
        source: 'admin',
        error,
        request,
        context,
      })
    )
    .catch(() => {
      // The error path must never throw again.
    });
};
