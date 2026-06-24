/**
 * API Client for SyncApply Backend
 * =================================
 *
 * Works in Next.js client runtime and keeps Vite env fallback for local continuity.
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.VITE_API_URL ||
  "http://localhost:8000";

/**
 * Make an authenticated API request
 */
async function apiRequest(endpoint, options = {}, token = null) {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(error.detail || 'API request failed');
  }
  
  return response.json();
}

/**
 * Fetch emails from Gmail
 */
export async function fetchEmails(token, query = 'in:inbox', maxResults = 10) {
  const params = new URLSearchParams({ query, max_results: maxResults });
  return apiRequest(`/api/emails?${params}`, {}, token);
}

/**
 * Fetch a single email by ID
 */
export async function fetchEmail(token, emailId) {
  return apiRequest(`/api/emails/${emailId}`, {}, token);
}

/**
 * Save an email as a job application
 */
export async function saveApplication(token, emailId) {
  return apiRequest(`/api/applications/save/${emailId}`, { method: 'POST' }, token);
}

/**
 * Get all saved applications (no auth needed for viewing)
 */
export async function getApplications() {
  return apiRequest('/api/applications');
}

/**
 * Process and save the latest email
 */
export async function processLatestEmail(token, query = 'in:inbox') {
  const params = new URLSearchParams({ query });
  return apiRequest(`/api/applications/process-latest?${params}`, { method: 'POST' }, token);
}

/**
 * Sync all historical emails and save job applications
 * 
 * This fetches multiple emails, filters out already-processed ones,
 * and processes the rest through the LLM.
 * 
 * @param {string} token - Google access token
 * @param {string} query - Gmail search query (default: 'in:inbox')
 * @param {number} maxEmails - Maximum emails to fetch (default: 100)
 * @returns {Promise<{
 *   success: boolean,
 *   message: string,
 *   total_fetched: number,
 *   already_processed: number,
 *   newly_processed: number,
 *   saved: number,
 *   skipped: number
 * }>}
 */
export async function syncAllEmails(token, query = 'in:inbox', maxEmails = 100) {
  const params = new URLSearchParams({ query, max_emails: maxEmails });
  return apiRequest(`/api/applications/sync-all?${params}`, { method: 'POST' }, token);
}

/**
 * Bulk sync historical emails with streaming progress.
 *
 * This calls the SSE endpoint and invokes the onProgress callback
 * for each event the server sends. The frontend can use these events
 * to update a progress bar and status messages in real time.
 *
 * @param {string} token - Google access token
 * @param {string} sinceDate - Start date in YYYY-MM-DD format
 * @param {function} onProgress - Called with each SSE event object:
 *   { stage: "scanning"|"found"|"filtering"|"fetching"|"analyzing"|"complete"|"error",
 *     message: string, ...extra fields depending on stage }
 * @returns {Promise<void>} Resolves when the stream ends
 */
export async function bulkSync(token, sinceDate, onProgress) {
  const params = new URLSearchParams({ since_date: sinceDate });

  const response = await fetch(`${API_BASE}/api/applications/bulk-sync?${params}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Bulk sync failed' }));
    throw new Error(error.detail || 'Bulk sync failed');
  }

  // Read the SSE stream line by line
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // SSE events are separated by double newlines
    const events = buffer.split('\n\n');
    // Keep the last incomplete chunk in the buffer
    buffer = events.pop();

    for (const event of events) {
      const line = event.trim();
      if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.slice(6));
          onProgress(data);
        } catch (parseError) {
          console.warn('Could not parse SSE event:', line);
        }
      }
    }
  }
}

/**
 * Daily sync for recent emails (last 2 days).
 *
 * This is a regular (non-streaming) API call meant for quick
 * daily catch-ups after the initial bulk import is done.
 *
 * @param {string} token - Google access token
 * @returns {Promise<SyncResult>}
 */
export async function dailySync(token) {
  return apiRequest('/api/applications/daily-sync', { method: 'POST' }, token);
}

/**
 * Remove duplicate applications (same company appearing multiple times).
 * Keeps the row with the best status. Safe to call multiple times.
 */
export async function deduplicateApplications() {
  return apiRequest('/api/applications/deduplicate', { method: 'POST' });
}

/**
 * Set up Gmail push notifications so new emails are tracked automatically.
 *
 * This tells the backend to register a Gmail watch via Pub/Sub.
 * The refresh_token is stored server-side so the backend can fetch
 * new emails on its own when a push notification arrives.
 *
 * Only needs to be called once after the user signs in.
 *
 * @param {string} token - Google access token
 * @param {string} refreshToken - Google refresh token (for background use)
 */
export async function setupGmailWatch(token, refreshToken) {
  return apiRequest(
    '/api/gmail/watch',
    {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    },
    token,
  );
}

/**
 * Health check
 */
export async function healthCheck() {
  return apiRequest('/');
}
