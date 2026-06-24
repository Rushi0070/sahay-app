"""
FastAPI Backend for SyncApply
=============================

This module provides the REST API that the frontend uses to interact with
Gmail and the Supabase database. It handles:
    - Token verification for protected endpoints
    - Email fetching from Gmail (with parallel processing for speed)
    - Saving job applications to the database
    - Gmail Push Notifications via Google Cloud Pub/Sub
    - Background auto-sync and watch renewal

Endpoints:
    GET  /                             - Health check
    GET  /api/emails                   - Fetch emails from Gmail
    GET  /api/emails/{email_id}        - Get a single email
    POST /api/applications/save/{id}   - Save an email as application
    GET  /api/applications             - Get all saved applications
    POST /api/applications/process-latest - Process the latest email
    POST /api/applications/bulk-sync   - SSE streaming bulk import
    POST /api/applications/daily-sync  - Quick sync (last 2 days)
    POST /api/applications/deduplicate - Remove duplicate rows
    POST /api/gmail/watch              - Set up Gmail push notifications
    POST /api/gmail/webhook            - Receive Pub/Sub push messages

Usage:
    python api.py
    
    Or with uvicorn directly:
    uvicorn api:app --reload
"""

# =============================================================================
# IMPORTS
# =============================================================================

import os
import json
import base64
import asyncio
import time
from typing import Optional
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, HTTPException, Depends, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import httpx
from dotenv import load_dotenv

from fetch_emails import (
    GmailFetcher, 
    JobApplicationTracker, 
    format_email_for_llm,
    ExtractedEmail
)
from llm_evoke import (
    extract_batch_email_info_using_gemini,
    prepare_email_summary,
    BATCH_SIZE,
)

# Load environment variables
load_dotenv()


# =============================================================================
# CONFIGURATION
# =============================================================================

# Check if we're running in production
# Set ENVIRONMENT=production in your deployment platform (Railway, etc.)
IS_PRODUCTION = os.getenv('ENVIRONMENT', 'development').lower() == 'production'

# Debug file path for logging email content during development
DEBUG_EMAIL_FILE = "email_for_llm.txt"

# Thread pool for parallel email fetching
# This allows us to fetch multiple emails concurrently
THREAD_POOL = ThreadPoolExecutor(max_workers=10)

# Google OAuth credentials (needed for refreshing tokens in background)
# These are the same credentials configured in your Supabase Google provider.
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")

# Google Cloud Pub/Sub topic for Gmail push notifications.
# Format: "projects/<project-id>/topics/<topic-name>"
GOOGLE_PUBSUB_TOPIC = os.getenv("GOOGLE_PUBSUB_TOPIC", "")


# =============================================================================
# SINGLETON INSTANCES
# =============================================================================

# Create a single JobApplicationTracker instance to reuse across requests
# This avoids creating a new Supabase client connection on every request
job_tracker = JobApplicationTracker()


# =============================================================================
# FASTAPI APP SETUP
# =============================================================================

app = FastAPI(
    title="SyncApply API",
    description="Gmail Job Application Tracker API - Fetch emails and track job applications",
    version="1.0.0"
)

# Configure CORS to allow frontend connections
# In production, you should restrict this to your actual frontend domain
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",    # Local Vite dev server (alternate port)
        "http://localhost:5173",    # Default Vite dev server
        "*"                         # Allow all origins (for development)
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup_deduplicate():
    """
    Runs once when the server starts (including every Railway deploy).
    Cleans up any duplicate rows that share the same company name,
    keeping the one with the best status.
    """
    try:
        result = job_tracker.deduplicate_applications()
        if result["removed"] > 0:
            print(f"Startup cleanup: removed {result['removed']} duplicates "
                  f"across {result['companies_merged']} companies. "
                  f"{result['kept']} applications remaining.")
        else:
            print("Startup cleanup: no duplicates found.")
    except Exception as e:
        print(f"Startup cleanup failed (non-fatal): {e}")


# =============================================================================
# REQUEST/RESPONSE MODELS
# =============================================================================

class EmailResponse(BaseModel):
    """
    Response model for email data.
    
    This represents the email data sent to the frontend.
    It includes only the fields needed for display.
    """
    id: str
    subject: Optional[str]
    sender: Optional[str]
    date: Optional[str]
    snippet: str
    body_text: str


class ApplicationResponse(BaseModel):
    """
    Response model for a job application.
    
    Represents a saved job application from the database.
    """
    company_name: Optional[str]
    job_title: Optional[str]
    status: Optional[str]
    email_id: Optional[str]


class SaveResult(BaseModel):
    """
    Response model for save operations.
    
    Indicates whether the save was successful and provides a message.
    """
    success: bool
    message: str
    data: Optional[ApplicationResponse] = None


class SyncResult(BaseModel):
    """
    Response model for sync-all operations.
    
    Provides detailed statistics about the sync operation.
    """
    success: bool
    message: str
    total_fetched: int      # Total emails fetched from Gmail
    already_processed: int # Emails processed through LLM
    saved: int             # Emails already in database (skipped)
    newly_processed: int      # Emails saved as job applications
    skipped: int            # Emails not job-related (by LLM)


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def save_email_for_debugging(email: ExtractedEmail):
    """
    Save email content to a file for debugging purposes.
    
    Only runs in development mode to avoid unnecessary disk I/O in production.
    The file is gitignored so it won't be committed.
    
    Args:
        email: The extracted email to save
    """
    # Skip in production to improve performance
    if IS_PRODUCTION:
        return
        
    formatted = format_email_for_llm(email)
    with open(DEBUG_EMAIL_FILE, "w", encoding="utf-8") as f:
        f.write(formatted)
    print(f"Debug: Saved email to {DEBUG_EMAIL_FILE}")


def extract_email_to_response(extracted: ExtractedEmail) -> EmailResponse:
    """
    Convert an ExtractedEmail to an EmailResponse.
    
    Helper function to avoid code duplication when converting emails.
    
    Args:
        extracted: The extracted email data
        
    Returns:
        EmailResponse object ready for API response
    """
    return EmailResponse(
        id=extracted.id,
        subject=extracted.headers.get("Subject"),
        sender=extracted.headers.get("From"),
        date=extracted.headers.get("Date"),
        snippet=extracted.snippet,
        body_text=extracted.body_text
    )


async def verify_google_token(authorization: str = Header(...)) -> str:
    """
    Verify the Google OAuth token from the Authorization header.
    
    This is a dependency function that validates the Bearer token
    by checking it against Google's tokeninfo endpoint.
    
    Args:
        authorization: The Authorization header value (e.g., "Bearer <token>")
        
    Returns:
        The validated access token
        
    Raises:
        HTTPException: If token is missing, invalid, or expired
    """
    # Check that header has correct format
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization header")
    
    # Extract the token
    token = authorization.replace("Bearer ", "")
    
    # Verify with Google's tokeninfo endpoint
    async with httpx.AsyncClient() as client:
        response = await client.get(
            "https://www.googleapis.com/oauth2/v1/tokeninfo",
            params={"access_token": token}
        )
        
        if response.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid or expired token")
    
    return token


# =============================================================================
# API ENDPOINTS
# =============================================================================

@app.get("/")
async def root():
    """
    Health check endpoint.
    
    Use this to verify the API is running.
    """
    return {"status": "ok", "service": "SyncApply API"}


@app.get("/api/emails", response_model=list[EmailResponse])
async def get_emails(
    query: str = "in:inbox",
    max_results: int = 10,
    token: str = Depends(verify_google_token)
):
    """
    Fetch emails from Gmail with parallel processing.
    
    This endpoint retrieves emails matching the given query and returns
    them in a format suitable for display in the frontend. Emails are
    fetched in parallel for improved performance.
    
    Args:
        query: Gmail search query (same syntax as Gmail search box)
               Examples:
               - "in:inbox" - All inbox emails
               - "from:company.com" - Emails from specific domain
               - "subject:application" - Emails with 'application' in subject
        max_results: Maximum number of emails to return (1-100)
        token: Validated Google access token (injected by dependency)
        
    Returns:
        List of EmailResponse objects
    """
    try:
        # Create fetcher with the validated token
        fetcher = GmailFetcher(access_token=token)
        
        # Get list of message IDs matching the query
        messages = fetcher.fetch_email_list(query=query, max_results=max_results)
        
        if not messages:
            return []
        
        # Fetch all emails in parallel using thread pool
        # This is much faster than fetching one at a time
        loop = asyncio.get_event_loop()
        tasks = [
            loop.run_in_executor(THREAD_POOL, fetcher.fetch_and_extract_email, msg["id"])
            for msg in messages
        ]
        extracted_emails = await asyncio.gather(*tasks)
        
        # Convert to response format
        emails = [extract_email_to_response(e) for e in extracted_emails]
        
        return emails
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/emails/{email_id}", response_model=EmailResponse)
async def get_email(
    email_id: str,
    token: str = Depends(verify_google_token)
):
    """
    Fetch a single email by its ID.
    
    Args:
        email_id: The Gmail message ID
        token: Validated Google access token (injected by dependency)
        
    Returns:
        EmailResponse with full email details
    """
    try:
        fetcher = GmailFetcher(access_token=token)
        extracted = fetcher.fetch_and_extract_email(email_id)
        
        return extract_email_to_response(extracted)
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/applications/save/{email_id}", response_model=SaveResult)
async def save_application(
    email_id: str,
    token: str = Depends(verify_google_token)
):
    """
    Process an email and save the job application to Supabase.
    
    This endpoint:
        1. Fetches the email from Gmail
        2. Uses the LLM to classify and extract information
        3. Saves to Supabase if it's a job application
    
    Args:
        email_id: The Gmail message ID to process
        token: Validated Google access token (injected by dependency)
        
    Returns:
        SaveResult indicating success or failure
    """
    try:
        # Fetch the email
        fetcher = GmailFetcher(access_token=token)
        extracted = fetcher.fetch_and_extract_email(email_id)
        
        # Save to debug file (only in development)
        save_email_for_debugging(extracted)
        
        # Save to database using singleton tracker (uses LLM extraction internally)
        success = job_tracker.save_application(extracted)
        
        if success:
            return SaveResult(
                success=True,
                message="Application saved successfully"
            )
        else:
            return SaveResult(
                success=False,
                message="Application already exists or email is not a job application"
            )
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/applications", response_model=list[dict])
async def get_applications():
    """
    Get all saved job applications from the database.
    
    This endpoint does not require authentication since viewing
    applications is not sensitive.
    
    Returns:
        List of application records from Supabase
    """
    try:
        # Use singleton tracker instead of creating new instance
        applications = job_tracker.get_all_applications()
        return applications
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/applications/process-latest", response_model=SaveResult)
async def process_latest_email(
    query: str = "in:inbox",
    token: str = Depends(verify_google_token)
):
    """
    Fetch the latest email matching query and save as application.
    
    This is a convenience endpoint for quickly processing the most
    recent email without needing to fetch the email list first.
    
    Args:
        query: Gmail search query to find the email
        token: Validated Google access token (injected by dependency)
        
    Returns:
        SaveResult indicating success or failure
    """
    try:
        fetcher = GmailFetcher(access_token=token)
        extracted, _ = fetcher.fetch_latest_email_for_llm(query=query)
        
        # Save to debug file (only in development)
        save_email_for_debugging(extracted)
        
        # Process and save using singleton tracker
        success = job_tracker.save_application(extracted)
        
        return SaveResult(
            success=success,
            message="Processed latest email" if success else "Already tracked or not a job application"
        )
        
    except ValueError as e:
        # No emails found matching query
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/applications/sync-all", response_model=SyncResult)
async def sync_all_emails(
    query: str = "in:inbox",
    max_emails: int = 100,
    token: str = Depends(verify_google_token)
):
    """
    Sync all historical emails and save job applications.
    
    This endpoint:
        1. Fetches email IDs from Gmail (lightweight, just IDs)
        2. Filters out emails already in the database
        3. Fetches full details only for NEW emails (parallel)
        4. Processes each through LLM and saves job applications
    
    This is optimized to skip emails we've already processed,
    saving both Gmail API calls and expensive LLM calls.
    
    Args:
        query: Gmail search query (e.g., "in:inbox", "in:inbox newer_than:30d")
        max_emails: Maximum number of emails to fetch (default 100, max 500)
        token: Validated Google access token (injected by dependency)
        
    Returns:
        SyncResult with detailed statistics
    """
    # Limit max_emails to prevent abuse
    max_emails = min(max_emails, 500)
    
    try:
        fetcher = GmailFetcher(access_token=token)
        
        # Step 1: Get all email IDs we've already processed
        processed_ids = job_tracker.get_processed_email_ids()
        
        # Step 2: Fetch email list from Gmail (just IDs, very fast)
        messages = fetcher.fetch_email_list(query=query, max_results=max_emails)
        total_fetched = len(messages)
        
        if not messages:
            return SyncResult(
                success=True,
                message="No emails found matching query",
                total_fetched=0,
                already_processed=0,
                newly_processed=0,
                saved=0,
                skipped=0
            )
        
        # Step 3: Filter out emails we've already processed
        new_message_ids = [
            msg["id"] for msg in messages 
            if msg["id"] not in processed_ids
        ]
        already_processed = total_fetched - len(new_message_ids)
        
        if not new_message_ids:
            return SyncResult(
                success=True,
                message="All emails already processed",
                total_fetched=total_fetched,
                already_processed=already_processed,
                newly_processed=0,
                saved=0,
                skipped=0
            )
        
        # Step 4: Fetch full details for new emails (parallel for speed)
        loop = asyncio.get_event_loop()
        tasks = [
            loop.run_in_executor(THREAD_POOL, fetcher.fetch_and_extract_email, msg_id)
            for msg_id in new_message_ids
        ]
        extracted_emails = await asyncio.gather(*tasks)
        
        # Step 5: Process each email through LLM and save
        saved_count = 0
        skipped_count = 0
        
        for email in extracted_emails:
            try:
                # save_application returns True if saved, False if skipped/duplicate
                if job_tracker.save_application(email):
                    saved_count += 1
                else:
                    skipped_count += 1
            except Exception as e:
                # Log but continue processing other emails
                print(f"Error processing email {email.id}: {e}")
                skipped_count += 1
        
        # Build result message
        message = f"Synced {len(new_message_ids)} new emails: {saved_count} saved, {skipped_count} skipped"
        if already_processed > 0:
            message += f" ({already_processed} already processed)"
        
        return SyncResult(
            success=True,
            message=message,
            total_fetched=total_fetched,
            already_processed=already_processed,
            newly_processed=len(new_message_ids),
            saved=saved_count,
            skipped=skipped_count
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# =============================================================================
# DEDUPLICATE
# =============================================================================

@app.post("/api/applications/deduplicate")
async def deduplicate_applications():
    """
    One-time cleanup: remove duplicate rows that share the same company name.

    Keeps the row with the best status and most specific job title.
    Safe to call multiple times -- if there are no duplicates it does nothing.
    """
    try:
        result = job_tracker.deduplicate_applications()
        return {
            "success": True,
            "message": f"Removed {result['removed']} duplicates across {result['companies_merged']} companies. {result['kept']} applications remaining.",
            **result,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# =============================================================================
# BULK SYNC (SSE STREAMING)
# =============================================================================

# Rate limit delay between Gemini batch calls (seconds).
# Gemini free tier allows ~15 requests per minute, so 4.5s between
# calls keeps us safely under the limit.
GEMINI_RATE_LIMIT_DELAY = 4.5

# How many email details to fetch from Gmail in one parallel batch.
# Keeps memory usage reasonable while still being fast.
FETCH_DETAIL_BATCH_SIZE = 50


def _sse_event(data: dict) -> str:
    """Format a dict as a Server-Sent Event line."""
    return f"data: {json.dumps(data)}\n\n"


@app.post("/api/applications/bulk-sync")
async def bulk_sync_emails(
    since_date: str,
    token: str = Depends(verify_google_token),
):
    """
    Bulk-import historical emails using a streaming progress response.

    This is the heavy-duty sync for first-time users who have months of
    job application emails to import. It uses:
        1. Smart Gmail query (skip promotions/social, filter by date)
        2. Parallel email detail fetching in batches
        3. Batched Gemini classification (10 emails per API call)
        4. Rate limiting to stay within free-tier limits

    The response is a Server-Sent Events stream so the frontend can
    display live progress to the user.

    Args:
        since_date: Start date in YYYY-MM-DD format (e.g. "2025-10-01")
        token: Validated Google access token
    """
    # Convert date format from YYYY-MM-DD to YYYY/MM/DD for Gmail query
    gmail_date = since_date.replace("-", "/")
    query = f"in:inbox -category:promotions -category:social after:{gmail_date}"

    async def event_stream():
        try:
            yield _sse_event({
                "stage": "scanning",
                "message": f"Scanning Gmail for emails since {since_date}...",
            })

            fetcher = GmailFetcher(access_token=token)

            # Step 1: Fetch all email IDs (paginated, just IDs -- very fast)
            all_messages = fetcher.fetch_all_email_ids(query=query, max_results=2000)
            total_found = len(all_messages)

            if total_found == 0:
                yield _sse_event({
                    "stage": "complete",
                    "message": "No emails found for this date range.",
                    "total_fetched": 0,
                    "already_processed": 0,
                    "saved": 0,
                    "skipped": 0,
                })
                return

            yield _sse_event({
                "stage": "found",
                "message": f"Found {total_found} emails (excluding promotions and social).",
                "total_emails": total_found,
            })

            # Step 2: Filter out already-processed emails
            processed_ids = job_tracker.get_processed_email_ids()
            new_message_ids = [
                msg["id"] for msg in all_messages
                if msg["id"] not in processed_ids
            ]
            already_processed = total_found - len(new_message_ids)

            if not new_message_ids:
                yield _sse_event({
                    "stage": "complete",
                    "message": "All emails already processed.",
                    "total_fetched": total_found,
                    "already_processed": already_processed,
                    "saved": 0,
                    "skipped": 0,
                })
                return

            yield _sse_event({
                "stage": "filtering",
                "message": f"{len(new_message_ids)} new emails to process ({already_processed} already done).",
                "new_emails": len(new_message_ids),
                "already_processed": already_processed,
            })

            # Step 3: Fetch full email details in parallel batches
            all_extracted = []
            loop = asyncio.get_event_loop()

            for batch_start in range(0, len(new_message_ids), FETCH_DETAIL_BATCH_SIZE):
                batch_ids = new_message_ids[batch_start:batch_start + FETCH_DETAIL_BATCH_SIZE]

                tasks = [
                    loop.run_in_executor(THREAD_POOL, fetcher.fetch_and_extract_email, msg_id)
                    for msg_id in batch_ids
                ]
                batch_results = await asyncio.gather(*tasks)
                all_extracted.extend(batch_results)

                yield _sse_event({
                    "stage": "fetching",
                    "message": f"Fetching email details... {len(all_extracted)}/{len(new_message_ids)}",
                    "current": len(all_extracted),
                    "total": len(new_message_ids),
                })

            # Step 4: Classify in batches of BATCH_SIZE using Gemini
            total_batches = (len(all_extracted) + BATCH_SIZE - 1) // BATCH_SIZE
            saved_count = 0
            skipped_count = 0
            error_count = 0
            batch_start_time = time.time()

            for batch_num, batch_start in enumerate(range(0, len(all_extracted), BATCH_SIZE), start=1):
                batch_emails = all_extracted[batch_start:batch_start + BATCH_SIZE]

                try:
                    # Build summaries for this batch
                    summaries = [
                        prepare_email_summary(i + 1, email)
                        for i, email in enumerate(batch_emails)
                    ]

                    # Run through Gemini (single API call for the whole batch)
                    batch_results = extract_batch_email_info_using_gemini(summaries)

                    for email, result in zip(batch_emails, batch_results):
                        try:
                            saved = job_tracker.save_application_from_result(
                                email.id,
                                result,
                                thread_id=email.thread_id,
                                applied_date=email.headers.get("Date"),
                            )
                            if saved:
                                saved_count += 1
                            else:
                                skipped_count += 1
                        except Exception as save_err:
                            print(f"Error saving email {email.id}: {save_err}")
                            error_count += 1

                except Exception as batch_err:
                    print(f"Error processing batch {batch_num}: {batch_err}")
                    error_count += len(batch_emails)

                # Calculate ETA based on average time per batch so far
                elapsed = time.time() - batch_start_time
                avg_per_batch = elapsed / batch_num
                remaining_batches = total_batches - batch_num
                eta_seconds = int(remaining_batches * avg_per_batch)

                if eta_seconds >= 60:
                    eta_display = f"{eta_seconds // 60}m {eta_seconds % 60}s remaining"
                elif remaining_batches > 0:
                    eta_display = f"{eta_seconds}s remaining"
                else:
                    eta_display = "finishing up..."

                yield _sse_event({
                    "stage": "analyzing",
                    "message": f"Analyzing with AI... batch {batch_num}/{total_batches} ({eta_display})",
                    "current_batch": batch_num,
                    "total_batches": total_batches,
                    "saved": saved_count,
                    "skipped": skipped_count,
                    "errors": error_count,
                    "eta_seconds": eta_seconds,
                })

                # Rate limit: wait between Gemini calls to stay under free tier
                if batch_num < total_batches:
                    await asyncio.sleep(GEMINI_RATE_LIMIT_DELAY)

            # Done
            total_time = int(time.time() - batch_start_time)
            summary_parts = [f"{saved_count} applications found"]
            if error_count > 0:
                summary_parts.append(f"{error_count} errors")

            yield _sse_event({
                "stage": "complete",
                "message": f"Import complete in {total_time}s. {', '.join(summary_parts)}.",
                "total_fetched": total_found,
                "already_processed": already_processed,
                "saved": saved_count,
                "skipped": skipped_count,
                "errors": error_count,
            })

        except Exception as e:
            yield _sse_event({
                "stage": "error",
                "message": f"Error during bulk sync: {str(e)}",
            })

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# =============================================================================
# DAILY SYNC
# =============================================================================

@app.post("/api/applications/daily-sync", response_model=SyncResult)
async def daily_sync_emails(
    token: str = Depends(verify_google_token),
):
    """
    Quick sync for recent emails (last 2 days).

    This is meant for daily use after the initial bulk import.
    It fetches recent inbox emails (excluding promotions/social),
    filters out already-processed ones, and runs the rest through
    batched Gemini classification.

    Since this only processes a small number of emails, it returns
    a normal JSON response instead of streaming.
    """
    # Look back 2 days to avoid missing emails from timezone differences
    query = "in:inbox -category:promotions -category:social newer_than:2d"

    try:
        fetcher = GmailFetcher(access_token=token)

        # Fetch recent email IDs
        messages = fetcher.fetch_email_list(query=query, max_results=100)
        total_fetched = len(messages)

        if not messages:
            return SyncResult(
                success=True,
                message="No new emails in the last 2 days.",
                total_fetched=0,
                already_processed=0,
                newly_processed=0,
                saved=0,
                skipped=0,
            )

        # Filter out already-processed emails
        processed_ids = job_tracker.get_processed_email_ids()
        new_message_ids = [
            msg["id"] for msg in messages
            if msg["id"] not in processed_ids
        ]
        already_processed = total_fetched - len(new_message_ids)

        if not new_message_ids:
            return SyncResult(
                success=True,
                message="All recent emails already processed.",
                total_fetched=total_fetched,
                already_processed=already_processed,
                newly_processed=0,
                saved=0,
                skipped=0,
            )

        # Fetch full details in parallel
        loop = asyncio.get_event_loop()
        tasks = [
            loop.run_in_executor(THREAD_POOL, fetcher.fetch_and_extract_email, msg_id)
            for msg_id in new_message_ids
        ]
        extracted_emails = await asyncio.gather(*tasks)

        # Classify in batches
        saved_count = 0
        skipped_count = 0

        for batch_start in range(0, len(extracted_emails), BATCH_SIZE):
            batch_emails = extracted_emails[batch_start:batch_start + BATCH_SIZE]

            summaries = [
                prepare_email_summary(i + 1, email)
                for i, email in enumerate(batch_emails)
            ]

            batch_results = extract_batch_email_info_using_gemini(summaries)

            for email, result in zip(batch_emails, batch_results):
                saved = job_tracker.save_application_from_result(
                    email.id,
                    result,
                    thread_id=email.thread_id,
                    applied_date=email.headers.get("Date"),
                )
                if saved:
                    saved_count += 1
                else:
                    skipped_count += 1

        message = f"Synced {len(new_message_ids)} new emails: {saved_count} saved, {skipped_count} skipped"
        if already_processed > 0:
            message += f" ({already_processed} already processed)"

        return SyncResult(
            success=True,
            message=message,
            total_fetched=total_fetched,
            already_processed=already_processed,
            newly_processed=len(new_message_ids),
            saved=saved_count,
            skipped=skipped_count,
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# =============================================================================
# GMAIL PUSH NOTIFICATIONS (Pub/Sub)
# =============================================================================
# These endpoints let the app receive real-time email notifications from
# Gmail so that application tracking happens automatically -- no manual
# "Sync" button needed.
#
# One-time Google Cloud setup required:
#   1. Create a GCP project (or reuse the one from Supabase Google auth)
#   2. Enable the Pub/Sub API
#   3. Create a Pub/Sub topic
#   4. Grant publish rights to: gmail-api-push@system.gserviceaccount.com
#   5. Create a push subscription pointing at:
#      https://<your-api-domain>/api/gmail/webhook
#   6. Set the GOOGLE_PUBSUB_TOPIC env var to the full topic name
#   7. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars
#      (same credentials from your Google OAuth / Supabase setup)


class WatchRequest(BaseModel):
    """Body for the watch setup endpoint."""
    refresh_token: str


@app.post("/api/gmail/watch")
async def setup_gmail_watch(
    body: WatchRequest,
    token: str = Depends(verify_google_token),
):
    """
    Set up Gmail push notifications for the current user.

    This tells Gmail: "whenever this user gets a new email, send a
    notification to our Pub/Sub topic."  The notification is then
    received by the /api/gmail/webhook endpoint below.

    The frontend should call this once after the user signs in and
    grants Gmail access. It also sends the refresh_token so the
    backend can act on the user's behalf later (when a push arrives).

    The watch expires after 7 days. The background renewal task
    (started on server boot) automatically renews it.
    """
    if not GOOGLE_PUBSUB_TOPIC:
        raise HTTPException(
            status_code=400,
            detail="GOOGLE_PUBSUB_TOPIC not configured on the server.",
        )

    try:
        fetcher = GmailFetcher(access_token=token)
        watch_result = fetcher.setup_watch(GOOGLE_PUBSUB_TOPIC)

        # Figure out the user's email from the token
        async with httpx.AsyncClient() as client:
            info = await client.get(
                "https://www.googleapis.com/oauth2/v1/tokeninfo",
                params={"access_token": token},
            )
            user_email = info.json().get("email", "")

        # Persist watch info + refresh token for background use
        job_tracker.store_user_watch(
            user_email=user_email,
            history_id=watch_result.get("historyId", ""),
            watch_expiration=int(watch_result.get("expiration", 0)),
            refresh_token=body.refresh_token,
        )

        return {
            "success": True,
            "message": "Gmail watch active. You will receive automatic updates.",
            "expiration": watch_result.get("expiration"),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/gmail/webhook")
async def gmail_push_webhook(request: Request):
    """
    Receive a push notification from Google Cloud Pub/Sub.

    When Gmail detects a new email for a watched user, it publishes
    a message to our Pub/Sub topic. The push subscription then POSTs
    that message here.

    The notification contains the user's email and a new historyId.
    We use the History API to fetch only the messages that arrived
    since our last known historyId, classify them, and save any
    job applications -- all automatically.
    """
    try:
        body = await request.json()
    except Exception:
        return {"status": "bad request"}

    # Decode the Pub/Sub message envelope
    message = body.get("message", {})
    raw_data = message.get("data", "")
    if not raw_data:
        return {"status": "no data"}

    try:
        decoded = base64.urlsafe_b64decode(raw_data).decode("utf-8")
        notification = json.loads(decoded)
    except Exception:
        return {"status": "decode error"}

    user_email = notification.get("emailAddress", "")
    new_history_id = notification.get("historyId", "")

    if not user_email:
        return {"status": "no email in notification"}

    # Look up this user's stored watch info (history_id + refresh_token)
    watch_info = job_tracker.get_user_watch(user_email)
    if not watch_info:
        print(f"Push received for {user_email} but no watch stored -- ignoring.")
        return {"status": "no watch found"}

    refresh_token = watch_info.get("refresh_token")
    old_history_id = watch_info.get("history_id", "")

    if not refresh_token or not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        print("Push received but missing credentials for token refresh.")
        return {"status": "credentials not configured"}

    try:
        # Get a fresh access token using the stored refresh token
        access_token = GmailFetcher.refresh_access_token(
            refresh_token, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
        )
        fetcher = GmailFetcher(access_token=access_token)

        # Fetch only the messages that arrived since our last check
        new_messages = fetcher.fetch_history(old_history_id)

        if not new_messages:
            job_tracker.update_user_history_id(user_email, new_history_id)
            return {"status": "no new messages"}

        # Deduplicate message IDs (Gmail can send multiple notifications)
        seen_ids = set()
        unique_messages = []
        for msg in new_messages:
            if msg["id"] not in seen_ids:
                seen_ids.add(msg["id"])
                unique_messages.append(msg)

        # Skip messages we already have in the database
        processed_ids = job_tracker.get_processed_email_ids()
        new_ids = [m["id"] for m in unique_messages if m["id"] not in processed_ids]

        if not new_ids:
            job_tracker.update_user_history_id(user_email, new_history_id)
            return {"status": "all messages already processed"}

        # Fetch full email details in parallel
        loop = asyncio.get_event_loop()
        tasks = [
            loop.run_in_executor(THREAD_POOL, fetcher.fetch_and_extract_email, msg_id)
            for msg_id in new_ids
        ]
        extracted_emails = await asyncio.gather(*tasks)

        # Classify in batches and save
        saved_count = 0
        for batch_start in range(0, len(extracted_emails), BATCH_SIZE):
            batch_emails = extracted_emails[batch_start:batch_start + BATCH_SIZE]
            summaries = [
                prepare_email_summary(i + 1, email)
                for i, email in enumerate(batch_emails)
            ]
            batch_results = extract_batch_email_info_using_gemini(summaries)

            for email, result in zip(batch_emails, batch_results):
                saved = job_tracker.save_application_from_result(
                    email.id,
                    result,
                    thread_id=email.thread_id,
                    applied_date=email.headers.get("Date"),
                )
                if saved:
                    saved_count += 1

        # Advance the stored historyId so we don't reprocess these
        job_tracker.update_user_history_id(user_email, new_history_id)
        print(f"Push sync for {user_email}: {len(new_ids)} emails, {saved_count} saved.")

        return {"status": "ok", "processed": len(new_ids), "saved": saved_count}

    except Exception as e:
        print(f"Error processing push for {user_email}: {e}")
        return {"status": "error", "detail": str(e)}


# =============================================================================
# BACKGROUND TASKS (watch renewal)
# =============================================================================

WATCH_RENEWAL_INTERVAL = 6 * 24 * 60 * 60   # 6 days in seconds


async def watch_renewal_loop():
    """
    Background task that renews Gmail watches before they expire.

    Gmail watches expire after 7 days. This loop runs every 6 days
    to renew them with a 1-day safety margin. It iterates over all
    users with active watches, refreshes their access tokens, and
    calls setup_watch again.

    Runs as a long-lived asyncio task started at server boot.
    """
    while True:
        await asyncio.sleep(WATCH_RENEWAL_INTERVAL)

        if not GOOGLE_PUBSUB_TOPIC or not GOOGLE_CLIENT_ID:
            continue

        print("Background: starting watch renewal cycle...")
        watches = job_tracker.get_all_active_watches()

        for watch in watches:
            user_email = watch.get("user_email", "?")
            refresh_token = watch.get("refresh_token")
            if not refresh_token:
                continue

            try:
                access_token = GmailFetcher.refresh_access_token(
                    refresh_token, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
                )
                fetcher = GmailFetcher(access_token=access_token)
                result = fetcher.setup_watch(GOOGLE_PUBSUB_TOPIC)

                job_tracker.store_user_watch(
                    user_email=user_email,
                    history_id=result.get("historyId", watch.get("history_id", "")),
                    watch_expiration=int(result.get("expiration", 0)),
                )
                print(f"  Renewed watch for {user_email}")
            except Exception as e:
                print(f"  Failed to renew watch for {user_email}: {e}")

        print("Background: watch renewal cycle complete.")


@app.on_event("startup")
async def start_background_tasks():
    """
    Start long-running background tasks when the server boots.

    Currently starts:
        - Gmail watch renewal loop (every 6 days)
    """
    if GOOGLE_PUBSUB_TOPIC and GOOGLE_CLIENT_ID:
        asyncio.create_task(watch_renewal_loop())
        print("Background task started: Gmail watch renewal (every 6 days)")
    else:
        print("Gmail push not configured -- skipping watch renewal task. "
              "Set GOOGLE_PUBSUB_TOPIC, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET "
              "to enable automatic sync.")


# =============================================================================
# RUN SERVER
# =============================================================================

if __name__ == "__main__":
    import uvicorn
    
    print("=" * 50)
    print("  SyncApply API Server")
    print("=" * 50)
    print()
    print(f"Environment: {'Production' if IS_PRODUCTION else 'Development'}")
    print("Starting server...")
    print("API docs available at: http://localhost:8000/docs")
    print()
    
    uvicorn.run(app, host="0.0.0.0", port=8000)
