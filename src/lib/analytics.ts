
import posthog from 'posthog-js';

const projectToken = import.meta.env.VITE_POSTHOG_KEY;
const apiHost = import.meta.env.VITE_POSTHOG_HOST;

let initialized = false;
let analyticsEnabled = false;

export function setAnalyticsConsent(granted: boolean) {
  if (!projectToken || !apiHost) {
    analyticsEnabled = false;
    return;
  }

  if (!granted) {
    analyticsEnabled = false;

    if (initialized) {
      posthog.reset();
      posthog.opt_out_capturing();
    }

    return;
  }

  if (!initialized) {
    posthog.init(projectToken, {
      api_host: apiHost,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      persistence: 'memory',
    });

    initialized = true;
  }

  posthog.opt_in_capturing();
  analyticsEnabled = true;
}

export function trackEvent(
  event: string,
  properties?: Record<string, string | number | boolean>
) {
  if (!analyticsEnabled || !initialized) return;

  posthog.capture(event, properties);
}

export function trackPageView(page: string) {
  trackEvent('page_viewed', { page });
}
