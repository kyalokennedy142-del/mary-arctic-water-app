import * as Sentry from "@sentry/react";

Sentry.init({
  // This reads the DSN from your .env file
  dsn: import.meta.env.VITE_SENTRY_DSN,

  // Integrations for better error tracking and session replay
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration({
      maskAllText: true, // Hides sensitive text (like names/emails) in session replays for privacy
      blockAllMedia: true,
    }),
  ],

  // Performance Monitoring (captures slow database queries)
  tracesSampleRate: 1.0, // Monitors 100% of transactions

  // Session Replay (lets you watch a video of what the user did before the error)
  replaysSessionSampleRate: 0.1, // Records 10% of normal sessions to save quota
  replaysOnErrorSampleRate: 1.0, // Records 100% of sessions where an error occurs
});

export { Sentry };
